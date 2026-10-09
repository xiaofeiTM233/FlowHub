// app/logs/page.tsx
'use client';

// React 相关
import React, { useRef } from 'react';
import { App, Tag } from 'antd';
import { ActionType, PageContainer, ProTable, ProColumns } from '@ant-design/pro-components';
import axios from 'axios';
import dayjs from 'dayjs';

// 类型定义
type LogItem = {
  _id: string;
  post_id?: string;
  aid?: string;
  platform?: string;
  status?: string;
  message?: string;
  duration?: number;
  createdAt?: string;
};

const LogPage: React.FC = () => {
  const actionRef = useRef<ActionType>(null);
  const { message } = App.useApp();

  /**
   * 表格列配置
   */
  const columns: ProColumns<LogItem>[] = [
    {
      title: '时间',
      dataIndex: 'createdAt',
      width: 170,
      search: false,
      render: (_, record) => dayjs(record.createdAt).format('YYYY-MM-DD HH:mm:ss'),
    },
    {
      title: '帖子',
      dataIndex: 'post_id',
      search: false,
      ellipsis: true,
      copyable: true,
    },
    {
      title: '账号',
      dataIndex: 'aid',
      search: false,
      width: 120,
    },
    {
      title: '平台',
      dataIndex: 'platform',
      width: 100,
    },
    {
      title: '状态',
      dataIndex: 'status',
      width: 100,
      valueType: 'select',
      fieldProps: {
        options: [
          { label: '成功', value: 'success' },
          { label: '失败', value: 'error' },
        ],
      },
      render: (_, record) => (
        <Tag color={record.status === 'success' ? 'success' : 'error'}>
          {record.status === 'success' ? '成功' : '失败'}
        </Tag>
      ),
    },
    {
      title: '消息',
      dataIndex: 'message',
      search: false,
      ellipsis: true,
    },
    {
      title: '耗时',
      dataIndex: 'duration',
      search: false,
      width: 100,
      render: (_, record) => (record.duration != null ? `${record.duration} ms` : '-'),
    },
  ];

  return (
    <PageContainer title="发布日志">
      <ProTable<LogItem>
        headerTitle="日志列表"
        rowKey="_id"
        actionRef={actionRef}
        columns={columns}
        cardBordered
        search={false}
        request={async (params) => {
          try {
            const response = await axios.get('/api/logs', {
              params: {
                current: params.current,
                pageSize: params.pageSize,
              },
            });
            if (response.data?.code === 0) {
              return {
                data: response.data.data.records,
                total: response.data.data.total,
                success: true,
              };
            }
            message.error(response.data?.message || '获取日志失败');
          } catch (error: any) {
            console.error('[Log] 获取日志失败:', error);
            message.error(error.response?.data?.message || '获取日志失败，请重试');
          }
          return { data: [], total: 0, success: false };
        }}
        pagination={{ defaultPageSize: 20, showSizeChanger: true }}
      />
    </PageContainer>
  );
};

export default LogPage;
