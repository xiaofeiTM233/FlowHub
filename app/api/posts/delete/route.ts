// app/api/posts/delete/route.ts
import { NextResponse } from "next/server";
import { deletePost } from '@/lib/delete';
import { withApi } from "@/lib/api";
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
  const deleteResults = await deletePost(post);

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