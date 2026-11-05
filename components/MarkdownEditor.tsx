// components/MarkdownEditor.tsx
'use client';

import React from 'react';
import dynamic from 'next/dynamic';
import '@uiw/react-md-editor/markdown-editor.css';
import '@uiw/react-markdown-preview/markdown.css';

/**
 * MarkdownEditor ｜ 对 @uiw/react-md-editor 的客户端包装
 * 编辑器依赖浏览器 DOM，用 dynamic + ssr:false 加载，避免服务端渲染报错
 */
export type MarkdownEditorProps = {
  /** 当前 Markdown 文本 */
  value?: string;
  /** 文本变化回调 */
  onChange?: (value?: string) => void;
  /** 编辑器高度（px） */
  height?: number;
  /** 输入框占位提示 */
  placeholder?: string;
};

const MDEditor = dynamic(() => import('@uiw/react-md-editor'), {
  ssr: false,
  loading: () => (
    <div
      style={{
        height: 460,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        border: '1px solid #d9d9d9',
        borderRadius: 8,
        color: '#8c8c8c',
      }}
    >
      编辑器加载中…
    </div>
  ),
});

export default function MarkdownEditor({ value = '', onChange, height = 460, placeholder }: MarkdownEditorProps) {
  return (
    // 固定浅色，避免跟随系统暗色后与 antd 主题不一致
    <div data-color-mode="light">
      <MDEditor
        value={value}
        onChange={onChange}
        height={height}
        preview="live"
        visibleDragbar={false}
        textareaProps={{ placeholder: placeholder || '支持 Markdown 语法，右侧可实时预览' }}
      />
    </div>
  );
}