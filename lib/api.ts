// lib/api.ts
import { NextRequest, NextResponse } from "next/server";
import { User } from "next-auth";
import { authApi } from "@/lib/auth";
import dbConnect from '@/lib/db';

export type ApiHandler = (request: NextRequest, user: User) => Promise<NextResponse>;

/**
 * API 路由包装器：统一数据库连接、鉴权与错误处理
 * @param handler 路由处理函数，接收 request 与已认证的 user
 * @param roles 允许访问的角色列表，不传则仅需登录
 * @param options 额外鉴权选项，见 authApi
 */
export function withApi(handler: ApiHandler, roles?: string[], options?: { allowCron?: boolean }) {
  return async (request: NextRequest, _context?: unknown): Promise<NextResponse> => {
    try {
      await dbConnect();
      // 鉴权
      const user = await authApi(request, options);
      if (!user || (roles && !roles.includes(user.role))) {
        return NextResponse.json({
          code: -4,
          message: 'Unauthorized'
        }, { status: 401 });
      }
      return await handler(request, user);
    } catch (error: any) {
      console.error('[Api] 请求处理失败:', error);
      return NextResponse.json({
        code: -1,
        message: error?.message || '服务器内部错误'
      }, { status: 500 });
    }
  };
}
