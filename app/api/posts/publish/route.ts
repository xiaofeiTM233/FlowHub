// app/api/posts/publish/route.ts
import { NextRequest, NextResponse } from "next/server";
import { publish, isAllSuccess } from '@/lib/publish';
import { withApi } from "@/lib/api";
import Post from '@/models/posts';

/**
 * 根据 _id 或请求体内容发布动态
 * @param request 包含 _id 或完整帖子内容的请求体
 * @returns 各平台发布结果
 */
export const POST = withApi(async (request) => {
  const body = await request.json();
  let post;

  // 1. 根据 _id 查找或创建帖子
  if (body._id) {
    post = await Post.findById(body._id);
    if (!post) {
      return NextResponse.json({
        code: -1,
        message: `未找到该帖子`
      }, { status: 404 });
    }
  } else {
    post = new Post({
      type: body.type || 'draft',
      timestamp: body.timestamp,
      sender: body.sender,
      content: body.content,
      results: {}
    });
    await post.save();
  }
  let results = post.results || {};

  // 如果是已发布状态，直接返回结果
  if (post.type === 'published') {
    return NextResponse.json({
      code: 1,
      message: "published",
      data: results
    }, { status: 200 });
  }

  // 指定了定时发布时间则保存后等待定时任务发布
  if (body.scheduled_at && body.scheduled_at > Date.now()) {
    post.type = 'scheduled';
    post.scheduled_at = body.scheduled_at;
    await post.save();
    return NextResponse.json({
      code: 0,
      message: "scheduled",
      data: { _id: post._id, scheduled_at: post.scheduled_at }
    }, { status: 200 });
  }

  // 2. 遍历平台发布
  results = await publish(post);

  // 3. 更新数据库中帖子（存在失败平台时标记为 partial，可再次调用本接口重试失败平台）
  post.type = isAllSuccess(results) ? 'published' : 'partial';
  post.results = results;
  post.markModified && post.markModified('results');
  await post.save();
  // 4. 返回处理结果
  return NextResponse.json({
    code: 0,
    message: "success",
    data: results
  }, { status: 200 });
}, ['admin', 'sysop']);
