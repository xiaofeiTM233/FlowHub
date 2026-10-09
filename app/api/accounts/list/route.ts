// app/api/accounts/list/route.ts
import { NextRequest, NextResponse } from 'next/server';
import { withApi } from '@/lib/api';
import Account from '@/models/accounts';

/*
 * 查询平台账号列表
 */
export const GET = withApi(async (request, user) => {
  const { searchParams } = request.nextUrl;
  const current = parseInt(searchParams.get('current') || '1', 10);
  const pageSize = parseInt(searchParams.get('pageSize') || '10', 10);
  const platform = searchParams.get('platform');
  const aid = searchParams.get('aid');
  const uid = searchParams.get('uid');
  const timeRange = searchParams.get('updatedAt') || searchParams.get('createdAt');

  const filter: Record<string, any> = {};
  if (platform) filter.platform = { $regex: platform, $options: 'i' };
  if (aid) filter.aid = { $regex: aid, $options: 'i' };
  if (uid) filter.uid = { $regex: uid, $options: 'i' };

  if (timeRange) {
    try {
      const [start, end] = JSON.parse(timeRange);
      if (start && end) {
        filter.$or = [
          { updatedAt: { $gte: new Date(start), $lte: new Date(end) } },
          { createdAt: { $gte: new Date(start), $lte: new Date(end) } },
        ];
      }
    } catch (e) {
      console.error('[AccountList] 时间范围解析失败', e);
    }
  }

  const total = await Account.countDocuments(filter);
  let records = await Account.find(filter)
    .sort({ updatedAt: -1 })
    .skip((current - 1) * pageSize)
    .limit(pageSize)
    .lean();
  records = records.map((r: any) => {
    const base: Record<string, any> = {
      _id: r._id,
      platform: r.platform,
      aid: r.aid,
      uid: r.uid,
      createdAt: r.createdAt,
      updatedAt: r.updatedAt,
    };
    if (user.role === 'sysop') {
      base.auth = r.auth || {};
      base.cookies = r.cookies || {};
      base.stats = r.stats || {};
    }
    return base;
  });

  return NextResponse.json({
    code: 0,
    message: '成功',
    data: {
      records,
      total
    }
  });
});
