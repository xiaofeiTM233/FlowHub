// lib/publish.ts
import Account from '@/models/accounts';
import Log from '@/models/logs';
import { biliPlus } from '@/lib/adapter/bili';
import { qzonePlusTrpc } from '@/lib/adapter/qzone';
import { getFile } from '@/lib/storage';

/**
 * 记录单平台发布日志
 */
async function logPublish(post: any, aid: string, platform: string, status: string, message: string, duration: number) {
  try {
    await Log.create({
      post_id: post._id?.toString(),
      aid,
      platform,
      status,
      message,
      duration
    });
  } catch (error) {
    console.error('[Publish] 写入发布日志失败:', error);
  }
}

/**
 * 将帖子发布到所有指定的平台
 * @param post 要发布的帖子对象
 * @returns 各平台发布结果
 */
export async function publish(post: any) {
  // 复制一份结果，避免发布过程中直接改动文档上的对象
  const results: Record<string, any> = { ...(post.results || {}) };
  const content = { ...post.content };

  // 已发布则直接返回结果
  if (post.type === 'published') {
    return results;
  }

  // 图片按需读取：适配器在上传每张图前才取 base64，避免整批图片常驻内存
  const loadImage = async (id: string): Promise<string> => {
    const [base64] = await getFile([id], 'base64');
    if (typeof base64 !== 'string') {
      throw new Error(`读取附件 ${id} 失败`);
    }
    return base64;
  };

  // 并发发布到各平台：单个平台失败（含账号缺失）不影响其他平台
  const platforms: string[] = Array.isArray(post.sender?.platform) ? post.sender.platform : [];
  await Promise.all(platforms.map(async (aid: string) => {
    // 已发布则跳过
    if (results[aid]?.status === 'success') return;
    const start = Date.now();
    let platform = 'unknown';
    let outcome: any;

    try {
      const account = await Account.findOne({ aid });
      if (!account) {
        // 账号缺失只影响该平台，不再让整批发布抛错中断
        outcome = { platform, status: 'error', message: `账号 ${aid} 不存在或已被删除` };
      } else {
        platform = account.platform || 'unknown';
        if (platform === 'bili') {
          // bili
          outcome = await biliPlus(account, content, loadImage);
        } else if (platform === 'qzone') {
          // qzone（trpc 版上传+发布）
          outcome = await qzonePlusTrpc(account, content, loadImage);
        } else {
          outcome = { platform, status: 'error', message: '不支持的平台' };
        }
      }
    } catch (error: any) {
      // 适配器异常也记录为失败结果，便于重试
      outcome = { platform, status: 'error', message: error?.message || String(error) };
    }
    results[aid] = outcome;
    // 记录发布日志
    await logPublish(post, aid, platform, outcome.status, outcome.message, Date.now() - start);
  }));

  return results;
}

/**
 * 判断发布结果是否全部成功
 * @param results 各平台发布结果
 */
export function isAllSuccess(results: Record<string, any> | undefined | null): boolean {
  if (!results) return false;
  const values = Object.values(results);
  return values.length > 0 && values.every((r: any) => r?.status === 'success');
}
