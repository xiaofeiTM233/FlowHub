import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  // @resvg/resvg-js 带 native 二进制，必须让 Next.js 不去打包它，
  // 否则部署到 Vercel / Lambda 后会报 "The input directory does not exist"。
  serverExternalPackages: ['@resvg/resvg-js'],
  // satori 引擎从 fonts/ 读字体；字体默认不入库，放了字体时才需要打进函数包
  outputFileTracingIncludes: {
    '/api/render': ['./fonts/**'],
    '/api/review': ['./fonts/**'],
  },
};

export default nextConfig;
