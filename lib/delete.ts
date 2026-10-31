// lib/delete.ts
import Account from '@/models/accounts';
import { biliDelete } from '@/lib/adapter/bili';
import { qzoneDelete, qzoneDeleteTrpc } from '@/lib/adapter/qzone';
import { resolveDeleteTarget } from '@/lib/deleteTarget';

/**
 * 删除帖子在各平台已发布的动态
 * @param post 帖子对象（读取 results）
 * @returns 各平台删除结果：成功时为平台原始响应，失败/跳过为 { platform, status, message }
 */
export async function deletePost(post: any): Promise<Record<string, any>> {
  const results = post.results || {};
  const deleteResults: Record<string, any> = {};

  for (const [aid, result] of Object.entries<any>(results)) {
    // 未发布成功的平台没有可删的动态，跳过而不是当成错误
    if (result?.status !== 'success') {
      deleteResults[aid] = {
        platform: result?.platform || 'unknown',
        status: 'skipped',
        message: '该平台未发布成功，跳过删除',
      };
      continue;
    }

    // 账号缺失只影响该平台
    const account = await Account.findOne({ aid });
    const platform = result?.platform || account?.platform || 'unknown';
    if (!account) {
      deleteResults[aid] = {
        platform,
        status: 'error',
        message: `账号 ${aid} 不存在或已被删除`,
      };
      continue;
    }

    // 解析待删动态的标识（qzone 优先 union_id，回退旧 CGI 的 t1_tid）
    const target = resolveDeleteTarget(platform, result);
    if (!target) {
      deleteResults[aid] = {
        platform,
        status: 'error',
        message: '未能在发布结果中找到用于删除的ID',
      };
      continue;
    }

    try {
      if (target.kind === 'bili') {
        deleteResults[aid] = await biliDelete(account, target.dynId);
      } else if (target.kind === 'qzone') {
        deleteResults[aid] = await qzoneDeleteTrpc(account, target.unionId);
      } else {
        deleteResults[aid] = await qzoneDelete(account, target.tid);
      }
    } catch (error: any) {
      deleteResults[aid] = {
        platform,
        status: 'error',
        message: error?.message || String(error),
      };
    }
  }

  return deleteResults;
}