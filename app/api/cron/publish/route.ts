// app/api/cron/publish/route.ts
import { NextRequest, NextResponse } from "next/server";
import { publish, isAllSuccess } from '@/lib/publish';
import { withApi } from "@/lib/api";
import Post from '@/models/posts';

/**
 * 定时发布任务（供 Vercel Cron 或外部定时器调用）
 * 扫描所有到期（scheduled_at <= 当前时间）的定时帖子并发布
 * 需通过环境变量 CRON_ENABLED=true 启用（默认关闭）
 * 鉴权：Vercel Cron 使用 Authorization: Bearer $CRON_SECRET；
 * 手动/外部调用仍可用 x-api-key 或登录会话
 */
export const GET = withApi(async () => {
  // 功能开关：默认关闭
  if (process.env.CRON_ENABLED !== 'true') {
    return new NextResponse(null, { status: 404 });
  }

  // 查找到期的定时帖子
  const posts = await Post.find({
    type: 'scheduled',
    scheduled_at: { $lte: Date.now() }
  });

  const published: string[] = [];
  for (const post of posts) {
    try {
      const results = await publish(post);
      // 存在失败平台时标记为 partial，下次调用发布接口可重试
      post.type = isAllSuccess(results) ? 'published' : 'partial';
      post.results = results;
      post.markModified && post.markModified('results');
      await post.save();
      published.push(post._id.toString());
      console.log(`[Cron][Publish] 定时发布完成: ${post._id}`);
    } catch (error) {
      console.error(`[Cron][Publish] 定时发布失败: ${post._id}`, error);
    }
  }

  return NextResponse.json({
    code: 0,
    message: "success",
    data: { total: posts.length, published }
  }, { status: 200 });
}, ['admin', 'sysop'], { allowCron: true });
