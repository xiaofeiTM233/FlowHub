// app/api/posts/delete/route.ts
import { NextResponse } from "next/server";
import { biliDelete } from '@/lib/adapter/bili';
import { qzoneDelete, qzoneDeleteTrpc } from '@/lib/adapter/qzone';
import { withApi } from "@/lib/api";
import Account from '@/models/accounts';
import Post from '@/models/posts';

/**
 * 根据帖子的 _id 删除其在各个平台发布的动态
 * @param request 包含帖子 _id 的 POST 请求
 * @returns 各平台删除结果
 */
export const POST = withApi(async (request) => {
  const body = await request.json();
  const { _id } = body;

  // 1. 检查请求体中是否包含 _id
  if (!_id) {
    return NextResponse.json({
      code: -1,
      message: "缺少 _id 参数"
    }, { status: 400 });
  }

  // 2. 根据 _id 查找帖子
  const post = await Post.findById(_id);
  if (!post) {
    return NextResponse.json({
      code: -1,
      message: `未找到该帖子`
    }, { status: 404 });
  }

  // 如果帖子已经是删除状态，可以提前返回
  if (post.type === 'deleted') {
    return NextResponse.json({
      code: 1,
      message: "该帖子已被删除"
    }, { status: 200 });
  }

  // 3. 逐平台删除（账号缺失、平台未发布成功等情况只影响该平台）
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

    const data = result.data ?? {};
    let remove: (() => Promise<any>) | null = null;
    if (platform === 'bili' && data.dyn_id_str) {
      const dynId = String(data.dyn_id_str);
      remove = () => biliDelete(account, dynId);
    } else if (platform === 'qzone') {
      // trpc 发布返回 union_id，优先用它走 trpc 删除
      if (result.union_id) {
        remove = () => qzoneDeleteTrpc(account, result.union_id);
      } else if (data.t1_tid) {
        // 旧 CGI 发布返回 t1_tid
        const tid = String(data.t1_tid);
        remove = () => qzoneDelete(account, tid);
      }
    }

    if (!remove) {
      deleteResults[aid] = {
        platform,
        status: 'error',
        message: '未能在发布结果中找到用于删除的ID',
      };
      continue;
    }

    try {
      deleteResults[aid] = await remove();
    } catch (error: any) {
      deleteResults[aid] = {
        platform,
        status: 'error',
        message: error?.message || String(error),
      };
    }
  }

  // 4. 更新数据库中帖子的状态为 "deleted"
  post.type = 'deleted';
  await post.save();

  // 5. 返回处理结果
  return NextResponse.json({
    code: 0,
    message: "删除成功",
    data: deleteResults
  }, { status: 200 });
}, ['admin', 'sysop']);