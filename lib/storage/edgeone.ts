// lib/storage/edgeone.ts
import { getStore, type Store } from '@edgeone/pages-blob';
import type { StorageAdapter, SaveResult, StorageConfig } from './types';

/**
 * EdgeOne Blob 适配器
 *
 * 腾讯云 EdgeOne 提供的分布式对象存储，与 Vercel Blob 用法类似，
 * 但读取对象需经 SDK 签名鉴权（COS STS 临时密钥），不暴露可直接访问的公开 URL，
 * 因此 src 存储为 key，读取由服务端中转（同 webdav/base64 路径）。
 *
 * 外部环境访问（非 Makers Functions 运行时）必须同时提供 projectId 与 token。
 * 凭证通过构造参数传入，由前端在设置页面配置后存入 Options。
 */
export class EdgeOneAdapter implements StorageAdapter {
  readonly type = 'edgeone' as const;

  private store: Store;

  constructor(config: StorageConfig) {
    if (!config.edgeoneToken || !config.edgeoneProjectId || !config.edgeoneStoreName) {
      throw new Error('EdgeOne Blob 凭证未完整配置，请在系统设置中填写所有必填项');
    }

    // token 模式：外部访问需同时提供 name / projectId / token
    this.store = getStore({
      name: config.edgeoneStoreName,
      projectId: config.edgeoneProjectId,
      token: config.edgeoneToken,
    });
  }

  async save(filename: string, buffer: Buffer): Promise<SaveResult> {
    const key = `${Date.now()}-${filename}`;
    // SDK 的 BlobInput 取 string | ArrayBuffer | Blob | ReadableStream。
    // Buffer 底层可能是 SharedArrayBuffer，这里复制到独立的 ArrayBuffer，
    // 既保证类型兼容，也避免 detach / 共享底层的副作用。
    const copy = new Uint8Array(buffer.byteLength);
    copy.set(buffer);
    const arrayBuffer = copy.buffer as ArrayBuffer;

    await this.store.set(key, arrayBuffer);

    return { src: key, size: buffer.length };
  }

  async load(src: string): Promise<Buffer> {
    const result = await this.store.get(src, { type: 'arrayBuffer' });
    if (result === null) {
      throw new Error(`EdgeOne Blob 下载失败: 对象 ${src} 不存在`);
    }
    return Buffer.from(result);
  }

  async remove(src: string): Promise<void> {
    await this.store.delete(src);
  }
}
