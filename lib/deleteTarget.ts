// lib/deleteTarget.ts

/** 删除目标：不同平台/发布路径用于定位待删动态的标识 */
export type DeleteTarget =
  | { kind: 'bili'; dynId: string }
  | { kind: 'qzone'; unionId: any }
  | { kind: 'qzone-cgi'; tid: string };

/**
 * resolveDeleteTarget | 从发布结果中解析可用的删除目标
 * @param platform 平台标识（bili / qzone）
 * @param result 该平台的发布结果（post.results[aid]）
 * @returns 删除目标；未发布成功或缺少标识时返回 null
 */
export function resolveDeleteTarget(platform: string, result: any): DeleteTarget | null {
  // 未发布成功的平台没有可删除的动态
  if (!result || result.status !== 'success') return null;
  const data = result.data ?? {};
  if (platform === 'bili') {
    return data.dyn_id_str ? { kind: 'bili', dynId: String(data.dyn_id_str) } : null;
  }
  if (platform === 'qzone') {
    // trpc 发布返回 union_id，优先用它走 trpc 删除
    if (result.union_id) return { kind: 'qzone', unionId: result.union_id };
    // 旧 CGI 发布返回 t1_tid
    if (data.t1_tid) return { kind: 'qzone-cgi', tid: String(data.t1_tid) };
  }
  return null;
}