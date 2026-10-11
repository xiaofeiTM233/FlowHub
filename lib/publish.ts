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
  let results = post.results || {};
  const content = { ...post.content };

  // 已发布则直接返回结果
  if (post.type === 'published') {
    return results;
  }

  // 图片引用 → base64（适配器仍使用 base64 上传）
  if (content.images && content.images.length > 0) {
    content.images = await getFile(content.images, 'base64');
  }

  // 并发发布到各平台
  await Promise.all(post.sender.platform.map(async (aid: string) => {
    // 已发布则跳过
    if (results[aid]?.status === 'success') return;
    const account = await Account.findOne({ aid });
    const start = Date.now();

    try {
      if (account.platform === 'bili') {
        // bili
        results[aid] = await biliPlus(account, content);
      } else if (account.platform === 'qzone') {
        // qzone（trpc 版上传+发布）
        results[aid] = await qzonePlusTrpc(account, content);
      } else {
        results[aid] = { platform: account.platform, status: 'error', message: '不支持的平台' };
      }
    } catch (error: any) {
      // 适配器异常也记录为失败结果，便于重试
      results[aid] = { platform: account.platform, status: 'error', message: error?.message || String(error) };
    }
    // 记录发布日志
    await logPublish(post, aid, account.platform, results[aid].status, results[aid].message, Date.now() - start);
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
