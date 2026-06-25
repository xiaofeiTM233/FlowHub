// app/api/storage/[id]/route.ts
import { NextRequest, NextResponse } from 'next/server';
import { getFile } from '@/lib/storage';

/**
 * 获取文件
 *
 * 策略：
 * - vercel / r2 (有公开URL) → 302 重定向到 src，浏览器直连存储服务，零中转
 * - edgeone / webdav / base64 → 服务端读取并返回 buffer（需认证或解码）
 */
export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    // 获取附件 ID
    const { id } = await params;
    const [meta] = await getFile([id], 'meta') as [{ type: string; src: string; format: string }];

    // vercel / r2 的 src 是公开可访问的 URL → 302 重定向，浏览器直连存储服务
    if ((meta.type === 'vercel' || meta.type === 'r2') && meta.src.startsWith('http')) {
      return NextResponse.redirect(meta.src, 302);
    }

    // webdav(需认证) / base64(需解码) / edgeone(需 SDK 签名鉴权) → 服务端中转
    const [buffer] = await getFile([id], 'buffer');
    // 返回文件内容
    return new NextResponse(new Uint8Array(buffer as Buffer), {
      headers: {
        'Content-Type': `image/${meta.format}`,
        'Cache-Control': 'public, max-age=86400'
      }
    });
  } catch (error: any) {
    return NextResponse.json(
      { code: -1, message: error.message || '文件不存在' },
      { status: 404 }
    );
  }
}
