// app/posts/[id]/page.tsx
'use client';

// React 相关
import React, { useEffect, useMemo, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';

// 第三方库
import {
  App,
  Button,
  Col,
  Descriptions,
  Form,
  Image,
  Input,
  Row,
  Select,
  Space,
  Tag,
  Typography,
  Upload,
} from 'antd';
import type { UploadFile, UploadProps } from 'antd';
import {
  ArrowLeftOutlined,
  PlusOutlined,
  ReloadOutlined,
  SaveOutlined,
} from '@ant-design/icons';
import { PageContainer, ProCard } from '@ant-design/pro-components';
import axios from 'axios';
import { useSession } from 'next-auth/react';
import dayjs from 'dayjs';

// 内部组件
import itemRender from '@/components/itemRender';
import MarkdownEditor from '@/components/MarkdownEditor';

/** 帖子状态下拉选项 */
const TYPE_OPTIONS = [
  { label: '草稿', value: 'draft' },
  { label: '已发布', value: 'published' },
  { label: '已删帖', value: 'deleted' },
];

/** 帖子来源下拉选项 */
const SOURCE_OPTIONS = [
  { label: '审核', value: 'review' },
  { label: '人工', value: 'manual' },
];

/** 图片附件 ID → 可访问的图片 URL */
const imgSrc = (id: string) => `/api/storage/${id}`;

/** 只取表单里实际存在的字段，避免把只读字段回写进表单 */
const toFormValues = (post: any) => ({
  _id: post?._id ?? undefined,
  type: post?.type ?? 'draft',
  sender: {
    source: post?.sender?.source ?? 'manual',
    platform: Array.isArray(post?.sender?.platform) ? post.sender.platform : [],
  },
  content: {
    title: post?.content?.title ?? '',
    text: post?.content?.text ?? '',
  },
});

/** 帖子里的附件 ID 列表 → antd Upload 的 fileList */
const toFileList = (post: any): UploadFile[] =>
  (Array.isArray(post?.content?.images) ? post.content.images : []).map((img: string, index: number) => {
    const url = imgSrc(img);
    return {
      uid: `-${index}`,
      name: `image-${index + 1}`,
      status: 'done' as const,
      url,
      thumbUrl: url,
      id: img,
    } as UploadFile;
  });

/**
 * 帖子新建 / 编辑页面
 * 左侧编辑标题、Markdown 正文与图片，右侧设置状态、来源与发布账号，底部固定操作栏
 */
const PostEditPage: React.FC = () => {
  const params = useParams();
  const rawId = params?.id;
  const pid = (Array.isArray(rawId) ? rawId[0] : rawId) as string;
  const isNew = pid === 'new';

  const { message } = App.useApp();
  const router = useRouter();
  const [form] = Form.useForm();

  // 状态管理
  const [post, setPost] = useState<any | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [fileList, setFileList] = useState<UploadFile[]>([]);
  const [uploading, setUploading] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [accounts, setAccounts] = useState<any[]>([]);
  const [previewIndex, setPreviewIndex] = useState(-1);

  // 会话校验：未登录跳转登录页
  useSession({
    required: true,
    onUnauthenticated() {
      message.warning('请先登录');
      router.push('/dashboard/login');
    },
  });

  /** 上传单个文件到存储后端，返回附件 ID */
  const uploadFile = async (file: File): Promise<string> => {
    const formData = new FormData();
    formData.append('file', file);
    const response = await axios.post('/api/storage', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    if (response.data.code !== 0) {
      throw new Error(response.data.message || '上传失败');
    }
    return response.data.data._id;
  };

  /** 处理图片变化：未上传的新文件先上传，再整体回写到 fileList */
  const handleImageChange: UploadProps['onChange'] = async ({ fileList: list }) => {
    const files = [...(list as any[])];
    const pending = files.filter((f) => f.originFileObj && !f.id);
    if (pending.length === 0) {
      setFileList(files);
      setDirty(true);
      return;
    }
    setUploading(true);
    const uploaded = await Promise.all(
      files.map(async (f: any) => {
        if (!f.originFileObj || f.id) return f;
        try {
          const id = await uploadFile(f.originFileObj as File);
          const url = imgSrc(id);
          return { ...f, status: 'done' as const, url, thumbUrl: url, id };
        } catch (error: any) {
          console.error('上传图片失败:', error);
          message.error(error.message || '上传失败');
          return { ...f, status: 'error' as const };
        }
      })
    );
    setUploading(false);
    setFileList(uploaded);
    setDirty(true);
  };

  // 已上传的图片（用于预览）
  const doneImages = useMemo(
    () => fileList.filter((file) => file.status === 'done' && (file as any).url),
    [fileList]
  );

  /** 发布账号下拉选项：账号列表 + 帖子里已有但已不存在的账号 ID */
  const platformOptions = useMemo(() => {
    const options: { label: string; value: string }[] = accounts.map((account) => ({
      label: `${account.platform || '账号'} · ${account.aid}`,
      value: account.aid,
    }));
    const known = new Set(options.map((option) => option.value));
    for (const aid of post?.sender?.platform || []) {
      if (!known.has(aid)) options.push({ label: String(aid), value: aid });
    }
    return options;
  }, [accounts, post]);

  // 加载帖子数据
  useEffect(() => {
    if (!pid) return;
    const fetchPost = async () => {
      try {
        const response = await axios.get(`/api/posts?id=${encodeURIComponent(pid)}`);
        if (response.data.code === 0) {
          const postData = response.data.data;
          setPost(postData);
          setFileList(toFileList(postData));
        } else {
          message.error(response.data.message || '获取帖子失败');
          router.back();
        }
      } catch (err: any) {
        message.error(err.response?.data?.message || err.message || '请求出错');
        router.back();
      } finally {
        setLoading(false);
      }
    };
    fetchPost();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pid]);

  // 加载可选发布账号（失败不影响编辑）
  useEffect(() => {
    axios
      .get('/api/accounts/list', { params: { current: 1, pageSize: 100 } })
      .then((response) => {
        if (response.data.code === 0) setAccounts(response.data.data.records || []);
      })
      .catch((err) => console.warn('[PostEdit] 获取账号列表失败:', err?.message));
  }, []);

  // 有未保存修改时，离开页面给出浏览器提示
  useEffect(() => {
    if (!dirty) return;
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [dirty]);

  /** 保存帖子：新建时写入后跳转到真实 ID，编辑时按 pid 更新 */
  const handleSubmit = async (values: any) => {
    setSubmitting(true);
    try {
      const images = (fileList as any[])
        .filter((file) => file.status === 'done' && file.id)
        .map((file) => file.id);
      const payload: any = {
        ...values,
        pid: isNew ? 'new' : pid,
        content: {
          ...(values.content || {}),
          images,
        },
      };
      // 新建时带上服务端给的预览 _id，接口据此 upsert；更新时 _id 不可写
      if (!isNew) delete payload._id;
      const response = await axios.post('/api/posts', { data: payload });
      if (response.data.code === 0) {
        const saved = response.data.data;
        setPost(saved);
        setDirty(false);
        message.success(isNew ? '创建成功' : '保存成功');
        if (isNew && saved?._id) {
          router.replace(`/posts/${saved._id}`);
        }
      } else {
        message.error(response.data.message || '保存失败');
      }
    } catch (err: any) {
      message.error(err.response?.data?.message || err.message || '请求出错');
    } finally {
      setSubmitting(false);
    }
  };

  /** 重置为最近一次保存的内容 */
  const handleReset = () => {
    form.setFieldsValue(toFormValues(post));
    setFileList(toFileList(post));
    setDirty(false);
  };

  // 加载状态处理
  if (loading) {
    return (
      <PageContainer
        loading
        header={{
          title: '',
          breadcrumb: {
            items: [{ path: '/posts/list', title: '帖子列表' }, { title: isNew ? '新建帖子' : pid }],
            itemRender,
          },
        }}
      />
    );
  }

  return (
    <PageContainer
      header={{
        title: '',
        breadcrumb: {
          items: [{ path: '/posts/list', title: '帖子列表' }, { title: isNew ? '新建帖子' : `编辑帖子 ${pid}` }],
          itemRender,
        },
        extra: [
          <Button key="back" icon={<ArrowLeftOutlined />} onClick={() => router.push('/posts/list')}>
            返回列表
          </Button>,
        ],
      }}
    >
      <Form
        form={form}
        layout="vertical"
        initialValues={toFormValues(post)}
        onValuesChange={() => setDirty(true)}
        onFinish={handleSubmit}
        disabled={submitting}
      >
        {/* 新建帖子时把预览 ID 一起提交，接口据此创建文档 */}
        <Form.Item name="_id" hidden>
          <Input />
        </Form.Item>
        <Row gutter={[16, 16]}>
          {/* 左侧：内容编辑 */}
          <Col xs={24} lg={16} xl={17}>
            <ProCard title="内容">
              <Form.Item
                name={['content', 'title']}
                label="标题"
                rules={[{ max: 100, message: '标题最多 100 个字符' }]}
              >
                <Input placeholder="请输入帖子标题（可留空）" maxLength={100} showCount allowClear />
              </Form.Item>

              <Form.Item
                name={['content', 'text']}
                label="正文"
                extra="支持 Markdown 语法，右侧实时预览；保存与发布均按原文提交"
              >
                <MarkdownEditor height={460} placeholder="在这里写正文，支持 Markdown 语法" />
              </Form.Item>

              <Form.Item label="图片" extra="最多 8 张，发布时按顺序随正文一起提交">
                <Upload
                  listType="picture-card"
                  fileList={fileList}
                  onChange={handleImageChange}
                  beforeUpload={() => false}
                  maxCount={8}
                  accept="image/*"
                  onPreview={(file) => {
                    const index = doneImages.findIndex((item) => item.uid === file.uid);
                    if (index >= 0) setPreviewIndex(index);
                  }}
                >
                  {fileList.length >= 8 || uploading ? null : (
                    <div>
                      <PlusOutlined />
                      <div style={{ marginTop: 8 }}>上传图片</div>
                    </div>
                  )}
                </Upload>
                <div style={{ display: 'none' }}>
                  <Image.PreviewGroup
                    preview={{
                      current: Math.max(0, previewIndex),
                      visible: previewIndex >= 0,
                      onVisibleChange: (visible) => {
                        if (!visible) setPreviewIndex(-1);
                      },
                    }}
                  >
                    {doneImages.map((file) => (
                      <Image key={file.uid} src={(file as any).url} alt={file.name} />
                    ))}
                  </Image.PreviewGroup>
                </div>
              </Form.Item>
            </ProCard>
          </Col>

          {/* 右侧：发布设置与帖子信息 */}
          <Col xs={24} lg={8} xl={7}>
            <Space orientation="vertical" size={16} style={{ display: 'flex' }}>
              <ProCard title="发布设置">
                <Form.Item name="type" label="状态" rules={[{ required: true, message: '请选择帖子状态' }]}>
                  <Select options={TYPE_OPTIONS} placeholder="请选择帖子状态" />
                </Form.Item>
                <Form.Item name={['sender', 'source']} label="来源">
                  <Select options={SOURCE_OPTIONS} disabled />
                </Form.Item>
                <Form.Item
                  name={['sender', 'platform']}
                  label="发布账号"
                  extra="可多选，发布时按账号 ID 分发到对应平台"
                >
                  <Select mode="tags" options={platformOptions} placeholder="选择要发布的账号" allowClear />
                </Form.Item>
              </ProCard>

              <ProCard title="帖子信息">
                <Descriptions
                  column={1}
                  size="small"
                  colon={false}
                  labelStyle={{ width: 96, color: '#8c8c8c' }}
                  items={[
                    {
                      key: 'id',
                      label: '帖子 ID',
                      children: post?._id && !isNew ? (
                        <Typography.Text copyable={{ text: String(post._id) }} style={{ fontFamily: 'monospace' }}>
                          {String(post._id)}
                        </Typography.Text>
                      ) : (
                        <Tag>新帖</Tag>
                      ),
                    },
                    {
                      key: 'cid',
                      label: 'cid',
                      children: post?.cid ? String(post.cid) : '—',
                    },
                    {
                      key: 'timestamp',
                      label: '时间戳',
                      children: post?.timestamp ? String(post.timestamp) : '—',
                    },
                    {
                      key: 'createdAt',
                      label: '创建时间',
                      children: post?.createdAt ? dayjs(post.createdAt).format('YYYY-MM-DD HH:mm:ss') : '—',
                    },
                    {
                      key: 'updatedAt',
                      label: '更新时间',
                      children: post?.updatedAt ? dayjs(post.updatedAt).format('YYYY-MM-DD HH:mm:ss') : '—',
                    },
                  ]}
                />
              </ProCard>
            </Space>
          </Col>
        </Row>

        {/* 底部固定操作栏 */}
        <div
          style={{
            position: 'sticky',
            bottom: 0,
            zIndex: 20,
            marginTop: 16,
            padding: '12px 20px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
            background: '#fff',
            border: '1px solid #f0f0f0',
            borderRadius: 8,
            boxShadow: '0 -4px 12px rgba(0, 0, 0, 0.06)',
          }}
        >
          <Space size="small" wrap>
            <Tag color={dirty ? 'warning' : 'success'}>{dirty ? '有未保存的修改' : '已保存'}</Tag>
            <Typography.Text type="secondary">共 {fileList.length} 张图片</Typography.Text>
          </Space>
          <Space>
            <Button icon={<ReloadOutlined />} onClick={handleReset} disabled={submitting}>
              重置
            </Button>
            <Button type="primary" icon={<SaveOutlined />} loading={submitting} onClick={() => form.submit()}>
              保存
            </Button>
          </Space>
        </div>
      </Form>
    </PageContainer>
  );
};

export default PostEditPage;