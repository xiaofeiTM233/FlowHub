// app/api/logs/route.ts
import { NextRequest, NextResponse } from 'next/server';
import { withApi } from '@/lib/api';
import Log from '@/models/logs';

/**
 * 获取发布日志列表
 * 支持分页和筛选（状态、平台、帖子ID）
 */
export const GET = withApi(async (request) => {
  const { searchParams } = request.nextUrl;
  const current = parseInt(searchParams.get('current') || '1', 10);
  const pageSize = parseInt(searchParams.get('pageSize') || '20', 10);
  const status = searchParams.get('status');
  const platform = searchParams.get('platform');
  const postId = searchParams.get('post_id');

  const filter: Record<string, any> = {};
  if (status) filter.status = status;
  if (platform) filter.platform = platform;
  if (postId) filter.post_id = postId;

  const total = await Log.countDocuments(filter);
  const records = await Log.find(filter)
    .sort({ createdAt: -1 })
    .skip((current - 1) * pageSize)
    .limit(pageSize)
    .lean();

  return NextResponse.json({
    code: 0,
    message: '成功',
    data: {
      records,
      total,
    },
  }, { status: 200 });
}, ['admin', 'sysop']);
