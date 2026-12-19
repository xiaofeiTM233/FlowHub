// lib/adapter/qzone.ts
import axios from 'axios';
import crypto from 'crypto';
import { imageSize } from 'image-size';
import Account from '@/models/accounts';

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/115.0.0.0 Safari/537.36';
const QUA = 'V1_HT5_QZ_9.9.32_001_IDC_B';

/**
 * qzoneStat | 获取空间访客
 * @param account 账号对象
 * @returns 今日浏览量字符串
 */
export async function qzoneStat(account: any): Promise<any> {
  console.log('[Adapter][qzone][qzoneStat]', `获取空间访客-${account.aid}`);
  try {
    // 账号基本信息
    const uid = account.uid;
    const g_tk = account.cookies.g_tk;
    const cookies = Object.entries(account.cookies).map(([key, value]) => `${key}=${value}`).join('; ');

    // 发起请求
    const url = `https://h5.qzone.qq.com/proxy/domain/g.qzone.qq.com/cgi-bin/friendshow/cgi_get_visitor_more?uin=${uid}&g_tk=${g_tk}&mask=7&page=1&fupdate=1&clear=1`;
    const response = await axios.get(url, { headers: { 'User-Agent': UA, Cookie: cookies } });

    // 处理响应数据
    const jsondata = response.data.replace('_Callback(', '').slice(0, -3);
    let result = JSON.parse(jsondata).data;
    delete result.items;
    return { code: 0, message: `今日浏览量为：${result.todaycount}`, data: result };
  } catch (err: any) {
    await qqCookies(account);
    return { code: -1, message: '出现错误: ' + (err.message || err) };
  }
}

/**
 * qzoneBlock | 屏蔽空间用户
 * @param account 账号对象
 * @param act_uin 目标用户的QQ号
 * @param action '1'为屏蔽, '2'为取消屏蔽
 * @returns 操作结果字符串
 */
export async function qzoneBlock(account: any, act_uin: string, action: '1' | '2' = '1'): Promise<any> {
  console.log('[Adapter][qzone][qzoneBlock]', `屏蔽空间用户-${account.aid}-${act_uin}`);
  try {
    // 检查在线
    const stat = await qzoneStat(account);
    if (stat.code !== 0) {
      account = await qqCookies(account);
    }
    // 账号基本信息
    const uid = account.uid;
    const g_tk = account.cookies.g_tk;
    const cookies = Object.entries(account.cookies).map(([key, value]) => `${key}=${value}`).join('; ');

    // 发起请求
    const body = new URLSearchParams({
      uin: uid,
      action,
      act_uin,
      fupdate: '1',
      qzreferrer: `https://user.qzone.qq.com/${uid}`
    });
    const response = await axios({
      method: 'post',
      url: `https://user.qzone.qq.com/proxy/domain/w.qzone.qq.com/cgi-bin/right/cgi_black_action_new?&g_tk=${g_tk}`,
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'User-Agent': UA,
        Cookie: cookies
      },
      data: body
    });

    // 处理响应数据
    const match = response.data.match(/frameElement\.callback\(([^]*)\);/);
    let callback;
    if (match && match[1]) {
      callback = JSON.parse(match[1].replace(/(\w+):/g, '"$1":'));
      return { code: 0, message: `投递空间完成：${callback.message} ${callback.data.name}`, data: callback.data };
    } else {
      return { code: -1, message: '操作失败：未找到返回信息' };
    }
  } catch (err: any) {
    return { code: -1, message: '出现错误: ' + (err.message || err) };
  }
}

/**
 * qzoneUpload | 上传空间图床
 * @param account 账号对象
 * @param base64 图片的base64字符串
 * @returns 上传结果data对象
 */
export async function qzoneUpload(account: any, base64: string): Promise<any> {
  console.log('[Adapter][qzone][qzoneUpload]', `上传空间图床-${account.aid}`);
  try {
    // 账号基本信息
    const uid = account.uid;
    const g_tk = account.cookies.g_tk;
    const cookies = Object.entries(account.cookies).map(([key, value]) => `${key}=${value}`).join('; ');

    // 发起请求
    const body = new URLSearchParams({
      filename: 'filename',
      uin: uid,
      p_skey: account.cookies.p_skey,
      uploadtype: '1',
      albumtype: '7',
      exttype: '0',
      refer: 'shuoshuo',
      output_type: 'json',
      charset: 'utf-8',
      output_charset: 'utf-8',
      upload_hd: '1',
      hd_width: '2048',
      hd_height: '10000',
      hd_quality: '96',
      backUrls: 'http://upbak.photo.qzone.qq.com/cgi-bin/upload/cgi_upload_image,http://119.147.64.75/cgi-bin/upload/cgi_upload_image',
      url: `https://up.qzone.qq.com/cgi-bin/upload/cgi_upload_image?g_tk=${g_tk}`,
      base64: '1',
      qzreferrer: `https://user.qzone.qq.com/${uid}`,
      picfile: base64
    });
    const response = await axios({
      method: 'post',
      url: `https://up.qzone.qq.com/cgi-bin/upload/cgi_upload_image?g_tk=${g_tk}`,
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'User-Agent': UA,
        Cookie: cookies
      },
      data: body
    });

    // 处理响应数据
    const jsondata = response.data.replace('_Callback(', '').slice(0, -3);
    //console.log('qzoneUpload result:', jsondata);
    const result = JSON.parse(jsondata).data;
    return result;
  } catch (err: any) {
    return { error: err.message || err };
  }
}

/**
 * qzonePublish | 发布空间说说
 * @param account 账号对象
 * @param u 图片信息对象
 * @param con 说说内容文本
 * @param ugc_right '1'为所有人可见, '64'为仅自己可见, '128'为部分好友不可见
 * @returns 请求状态码或错误信息
 */
export async function qzonePublish(account: any, pics: any[], con: string, ugc_right: string = '128'): Promise<any> {
  console.log('[Adapter][qzone][qzonePublish]', `发布空间说说-${account.aid}-${ugc_right}`);
  try {
    // 账号基本信息
    const uid = account.uid;
    const g_tk = account.cookies.g_tk;
    const cookies = Object.entries(account.cookies).map(([key, value]) => `${key}=${value}`).join('; ');

    let richtype = '';
    let richval = '';
    let pic_bo = '';
    if (pics.length > 0) {
      // richval多图用\t分割 不记得为什么之前type写死为3了
      richval = pics.map(i => `${uid},${i.albumid},${i.lloc},${i.sloc},${i.type},${i.width},${i.height},,${i.width},${i.height}`).join('\t');
      // pic_bo每张图的bo用,分割
      const bo = pics.map(i => new URLSearchParams(new URL(i.pre).search).get('bo') || '');
      pic_bo = `${bo.join(',')}  ${bo.join(',')}`;
      // richtype
      richtype = '1'
    }

    // 发起请求
    const body = new URLSearchParams({
      syn_tweet_verson: '1',
      paramstr: '1',
      pic_template: '', // 不设置图片模板好像更好
      richtype,
      richval,
      special_url: '',
      subrichtype: '1',
      pic_bo,
      con: con || '',
      feedversion: '1',
      ver: '1',
      to_sign: '0',
      hostuin: uid,
      code_version: '1',
      format: 'json', // 才发现可以直接输出json
      qzreferrer: `https://user.qzone.qq.com/${uid}`,
      // allow_uins: '800013811', // 腾讯社区开放平台
      ugc_right
    });
    if (ugc_right === '128') {
      body.append('allow_uins', '800013811');
    }
    const response = await axios({
      method: 'post',
      url: `https://user.qzone.qq.com/proxy/domain/taotao.qzone.qq.com/cgi-bin/emotion_cgi_publish_v6?&g_tk=${g_tk}`,
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'User-Agent': UA,
        Cookie: cookies
      },
      data: body
    });
    //console.log('qzonePublish result:', response.data);
    return response.data;
  } catch (err: any) {
    return { error: err.message || err };
  }
}

/**
 * qzoneDelete | 删除空间说说
 * @param account 账号对象
 * @param tid 说说tid
 * @returns 删除结果响应数据或错误信息
 */
export async function qzoneDelete(account: any, tid: string): Promise<any> {
  console.log('[Adapter][qzone][qzoneDelete]', `删除空间说说-${account.aid}-${tid}`);
  try {
    // 检查在线
    const stat = await qzoneStat(account);
    if (stat.code !== 0) {
      account = await qqCookies(account);
    }
    // 账号基本信息
    const uid = account.uid;
    const g_tk = account.cookies.g_tk;
    const cookies = Object.entries(account.cookies).map(([key, value]) => `${key}=${value}`).join('; ');

    // 发起请求
    const data = new URLSearchParams({
      hostuin: uid,
      tid,
      t1_source: '1',
      code_version: '1',
      qzreferrer: `https://user.qzone.qq.com/${uid}/infocenter`,
      format: 'json'
    });
    const response = await axios({
      method: 'post',
      url: `https://user.qzone.qq.com/proxy/domain/taotao.qzone.qq.com/cgi-bin/emotion_cgi_delete_v6?g_tk=${g_tk}`,
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'User-Agent': UA,
        Cookie: cookies
      },
      data
    });
    return response.data;
  } catch (err: any) {
    return { error: err.message || err };
  }
}

/**
 * qzonePlus ｜ 封装：上传+发布
 * @param account 账号对象
 * @param content 帖子内容（images 为附件 ID）
 * @param loadImage 按附件 ID 读取 base64 的函数
 * @returns 发布结果
 */
export async function qzonePlus(account: any, content: { text: string, images: string[] }, loadImage: (id: string) => Promise<string>) {
  console.log('[Adapter][qzone][qzonePlus]', `封装-${account.aid}`);
  try {
    // 检查在线
    const stat = await qzoneStat(account);
    if (stat.code !== 0) {
      account = await qqCookies(account);
    }
    const pics = [];
    if (content.images && content.images.length > 0) {
      for (const imageId of content.images) {
        // 逐张读取并上传，避免一次性把所有图片转成 base64 常驻内存
        const base64 = await loadImage(imageId);
        pics.push(await qzoneUpload(account, base64));
      }
    }
    const data = await qzonePublish(account, pics, content.text);
    if (data.code !== 0) {
      return { platform: 'qzone', status: 'error', message: data };
    }
    return { platform: 'qzone', status: 'success', data };
  } catch (error: any) {
    return { platform: 'qzone', status: 'error', message: error.message };
  }
}

/**
 * qqCookies | 通过API获取cookies并更新account
 * @param account 账号对象
 * @param token access_token
 * @returns 更新后的cookies对象
 */
export async function qqCookies(account: any): Promise<any> {
  console.log('[Adapter][qzone][qqCookies]', `更新QQcookies-${account.aid}`);
	try {
    if (!account.auth) { return account } // 不支持则不更新
		const resp = await axios.get(`${account.auth.url}/get_cookies?access_token=${account.auth.token}&domain=user.qzone.qq.com`, { headers: { 'User-Agent': UA } });
		const cookiesStr = resp.data.data.cookies;
		let qqcookies: any = {};
		cookiesStr.split('; ').forEach((c: string) => {
			const [key, value] = c.split(';')[0].split('=');
			if (qqcookies[key] === undefined) qqcookies[key] = value;
		});
		qqcookies.g_tk = generateGtk(qqcookies.p_skey);
		await Account.findOneAndUpdate({ aid: account.aid }, { $set: { cookies: qqcookies } });
    account.cookies = qqcookies;
		return account;
	} catch (err: any) {
		throw new Error('更新QQcookies失败: ' + (err.message || err));
	}
}

function generateGtk(skey: string): string {
	let hashVal = 5381;
	for (let i = 0; i < skey.length; i++) {
		hashVal = (hashVal << 5) + hashVal + skey.charCodeAt(i);
	}
	return (hashVal & 2147483647).toString();
}

/**
 * trpcPost | trpc 接口通用请求
 * @param account 账号对象
 * @param service 服务路径，如 trpc.qzone.feeds_writer.FeedsWriter/PublishFeed
 * @param command x-oidb 中的 uint32_command，如 '0x9775'
 * @param serviceType x-oidb 中的 uint32_service_type
 * @param data 请求体（JSON）
 * @param auth 是否为 /auth/ 前缀接口（鉴权参数为 bkn，如 ApplyBatch/FinishBatch）
 * @returns 响应数据
 */
async function trpcPost(account: any, service: string, command: string, serviceType: number, data?: any, auth: boolean = false): Promise<any> {
	const g_tk = account.cookies.g_tk;
	const cookies = Object.entries(account.cookies).map(([key, value]) => `${key}=${value}`).join('; ');
	const prefix = auth ? 'auth' : 'v1';
	const response = await axios({
		method: 'post',
		url: `https://h5.qzone.qq.com/http2rpc/gotrpc/${prefix}/${service}?${auth ? 'bkn' : 'g_tk'}=${g_tk}`,
		headers: {
			'Content-Type': 'application/json',
			'User-Agent': UA,
			'x-oidb': JSON.stringify({ uint32_command: command, uint32_service_type: serviceType }),
			'x-web-qua': QUA,
			Cookie: cookies
		},
		data
	});
	return response.data;
}

/**
 * qzoneStatTrpc | trpc 获取空间访客
 * @param account 账号对象
 * @returns 今日浏览量字符串
 */
export async function qzoneStatTrpc(account: any): Promise<any> {
	console.log('[Adapter][qzone][qzoneStatTrpc]', `获取空间访客-${account.aid}`);
	try {
		const resp = await trpcPost(account, 'trpc.qzone.feeds_reader.FeedsReader/GetFriendFeedPageHead', '0x9a2d', 1, {});
		if (resp?.retcode !== 0) {
			return { code: -1, message: resp?.message || '获取空间访客失败' };
		}
		const data = resp?.data ?? {};
		const todaycount = data.visitor?.today_visitor_cnt ?? data.new_visitor_info?.today_cnt ?? 0;
		const visitorcount = data.visitor?.visitor_cnt ?? data.new_visitor_info?.total_visitor_cnt ?? 0;
		return { code: 0, message: `今日浏览量为：${todaycount}`, data: { todaycount, visitorcount } };
	} catch (err: any) {
		try {
			await qqCookies(account);
		} catch {
			// cookies 刷新失败不覆盖原始请求错误
		}
		return { code: -1, message: '出现错误: ' + (err.message || err) };
	}
}

// sliceupload protobuf wire type，仅覆盖协议用到的类型
const PROTO_VARINT = 0;
const PROTO_FIXED64 = 1;
const PROTO_BYTES = 2;
const PROTO_FIXED32 = 5;
const BIG_ZERO = BigInt(0);
const BIG_THREE = BigInt(3);
const BIG_SEVEN = BigInt(7);
const BIG_70 = BigInt(70);
const BIG_7F = BigInt(0x7f);

interface ProtoField {
	field: number;
	wireType: number;
	varint?: bigint;
	bytes?: Buffer;
	fixed32?: Buffer;
	fixed64?: Buffer;
}

interface SliceUploadReq {
	appId: number;
	seq: number;
	fromUid: string;
	ukey: string;
	rangeStart: number;
	rangeEnd: number;
	rangeSha1: Buffer;
	cumulateSha1List: Buffer[];
	data: Buffer;
	extendType?: number;
	extendInfo?: Buffer;
}

interface SliceUploadRsp {
	protoVersion: number;
	appId: number;
	seq: number;
	retcode: number;
	retmsg: string;
	retryable: boolean;
	retrytype: number;
	fileid: string;
	fileSha1: Buffer;
	rangeStart: number;
	rangeEnd: number;
	sliceBitmap: Buffer;
	progress: number;
	ukey: string;
	ukeyUpdated: boolean;
	extendType: number;
	extendInfo: Buffer;
}

// 负数 int32 在 protobuf 中按 64 位补码编码为 10 字节 varint
function encodeVarint(value: number | bigint): Buffer {
	let current = typeof value === 'bigint' ? value : BigInt(Math.trunc(value));
	if (current < BIG_ZERO) current = BigInt.asUintN(64, current);
	const bytes: number[] = [];
	do {
		let byte = Number(current & BIG_7F);
		current >>= BIG_SEVEN;
		if (current > BIG_ZERO) byte |= 0x80;
		bytes.push(byte);
	} while (current > BIG_ZERO);
	return Buffer.from(bytes);
}

function encodeTag(field: number, wireType: number): Buffer {
	return encodeVarint((BigInt(field) << BIG_THREE) | BigInt(wireType));
}

function encodeVarintField(field: number, value: number | bigint): Buffer {
	return Buffer.concat([encodeTag(field, PROTO_VARINT), encodeVarint(value)]);
}

function encodeBytesField(field: number, data: Buffer): Buffer {
	return Buffer.concat([encodeTag(field, PROTO_BYTES), encodeVarint(data.length), data]);
}

function encodeStringField(field: number, value: string): Buffer {
	return encodeBytesField(field, Buffer.from(value, 'utf8'));
}

function decodeVarint(buffer: Buffer, offset: number): [bigint, number] {
	let result = BIG_ZERO;
	let shift = BIG_ZERO;
	let position = offset;
	while (position < buffer.length) {
		const byte = buffer[position++];
		result |= BigInt(byte & 0x7f) << shift;
		if ((byte & 0x80) === 0) return [result, position];
		shift += BIG_SEVEN;
		if (shift > BIG_70) throw new Error('protobuf varint 过长');
	}
	throw new Error('protobuf varint 截断');
}

function decodeProtoFields(buffer: Buffer): ProtoField[] {
	const fields: ProtoField[] = [];
	let offset = 0;
	while (offset < buffer.length) {
		const [key, keyEnd] = decodeVarint(buffer, offset);
		offset = keyEnd;
		const field = Number(key >> BIG_THREE);
		const wireType = Number(key & BIG_SEVEN);
		if (wireType === PROTO_VARINT) {
			const [value, end] = decodeVarint(buffer, offset);
			offset = end;
			fields.push({ field, wireType, varint: value });
		} else if (wireType === PROTO_BYTES) {
			const [length, lengthEnd] = decodeVarint(buffer, offset);
			offset = lengthEnd;
			const size = Number(length);
			if (offset + size > buffer.length) throw new Error('protobuf 数据越界');
			fields.push({ field, wireType, bytes: buffer.subarray(offset, offset + size) });
			offset += size;
		} else if (wireType === PROTO_FIXED32) {
			if (offset + 4 > buffer.length) throw new Error('protobuf 数据越界');
			fields.push({ field, wireType, fixed32: buffer.subarray(offset, offset + 4) });
			offset += 4;
		} else if (wireType === PROTO_FIXED64) {
			if (offset + 8 > buffer.length) throw new Error('protobuf 数据越界');
			fields.push({ field, wireType, fixed64: buffer.subarray(offset, offset + 8) });
			offset += 8;
		} else {
			throw new Error(`不支持的 protobuf wire type: ${wireType}`);
		}
	}
	return fields;
}

/**
 * encodeSliceUploadReq | 编码分片上传请求体 SliceUploadReqBody
 * @param input 分片参数（rangeEnd 为含端点的结束偏移）
 * @returns protobuf 二进制请求体
 */
function encodeSliceUploadReq(input: SliceUploadReq): Buffer {
	// CumulateSha1List：repeated bytes sha1 = 1
	const cumulate = Buffer.concat(input.cumulateSha1List.map(hash => encodeBytesField(1, hash)));
	const parts: Buffer[] = [
		encodeStringField(1, input.fromUid),
		encodeStringField(2, input.ukey),
		encodeVarintField(3, input.rangeStart),
		encodeVarintField(4, input.rangeEnd),
		encodeBytesField(5, input.rangeSha1),
		encodeBytesField(6, cumulate),
		encodeBytesField(7, input.data)
	];
	// 协议要求 extend_type 仅大于 0 时携带
	if (input.extendType && input.extendType > 0) parts.push(encodeVarintField(100, input.extendType));
	if (input.extendInfo && input.extendInfo.length > 0) parts.push(encodeBytesField(101, input.extendInfo));
	return Buffer.concat([
		encodeVarintField(1, 1),
		encodeVarintField(2, input.appId),
		encodeVarintField(3, input.seq),
		encodeBytesField(107, Buffer.concat(parts))
	]);
}

/**
 * decodeSliceUploadRsp | 解码分片上传响应体 SliceUploadRspBody
 * @param buffer protobuf 二进制响应体
 * @returns 解析后的响应数据
 */
function decodeSliceUploadRsp(buffer: Buffer): SliceUploadRsp {
	const result: SliceUploadRsp = {
		protoVersion: 0,
		appId: 0,
		seq: 0,
		retcode: 0,
		retmsg: '',
		retryable: false,
		retrytype: 0,
		fileid: '',
		fileSha1: Buffer.alloc(0),
		rangeStart: 0,
		rangeEnd: 0,
		sliceBitmap: Buffer.alloc(0),
		progress: 0,
		ukey: '',
		ukeyUpdated: false,
		extendType: 0,
		extendInfo: Buffer.alloc(0)
	};
	for (const field of decodeProtoFields(buffer)) {
		if (field.field === 1 && field.varint !== undefined) result.protoVersion = Number(field.varint);
		if (field.field === 2 && field.varint !== undefined) result.appId = Number(field.varint);
		if (field.field === 3 && field.varint !== undefined) result.seq = Number(field.varint);
		if (field.field === 4 && field.varint !== undefined) result.retcode = Number(BigInt.asIntN(32, field.varint));
		if (field.field === 5 && field.bytes) result.retmsg = field.bytes.toString('utf8');
		if (field.field === 6 && field.varint !== undefined) result.retryable = field.varint !== BIG_ZERO;
		if (field.field === 7 && field.varint !== undefined) result.retrytype = Number(BigInt.asIntN(32, field.varint));
		if (field.field === 107 && field.bytes) {
			for (const inner of decodeProtoFields(field.bytes)) {
				if (inner.field === 1 && inner.bytes) result.fileid = inner.bytes.toString('utf8');
				if (inner.field === 2 && inner.bytes) result.fileSha1 = Buffer.from(inner.bytes);
				if (inner.field === 3 && inner.varint !== undefined) result.rangeStart = Number(inner.varint);
				if (inner.field === 4 && inner.varint !== undefined) result.rangeEnd = Number(inner.varint);
				if (inner.field === 5 && inner.bytes) result.sliceBitmap = Buffer.from(inner.bytes);
				if (inner.field === 6 && inner.fixed32) result.progress = inner.fixed32.readFloatLE(0);
				if (inner.field === 7 && inner.bytes) result.ukey = inner.bytes.toString('utf8');
				if (inner.field === 8 && inner.varint !== undefined) result.ukeyUpdated = inner.varint !== BIG_ZERO;
				if (inner.field === 100 && inner.varint !== undefined) result.extendType = Number(inner.varint);
				if (inner.field === 101 && inner.bytes) result.extendInfo = Buffer.from(inner.bytes);
			}
		}
	}
	return result;
}

/**
 * qzoneSliceUpload | 逐片上传图片字节到 sliceupload 接口
 * @param buffer 图片二进制
 * @param uid 用户 QQ 号
 * @param ukey HandleProcess 下发的上传密钥
 * @param domain 上传域名
 * @param appId storeAppId
 * @param partSize 分片字节数
 * @param extendType 配置下发的 extendType
 * @param extendInfo 配置下发的 extendInfo
 * @returns 文件 ID、extend 信息或错误
 */
async function qzoneSliceUpload(buffer: Buffer, uid: string, ukey: string, domain: string, appId: number, partSize: number, extendType: number, extendInfo?: Buffer): Promise<{ fileid: string, extendType: number, extendInfo?: Buffer, error?: string }> {
	const total = buffer.length;
	const chunkSize = Math.max(1, partSize || 1048576);
	let currentUkey = ukey;
	let currentExtendType = extendType ?? 0;
	let currentExtendInfo = extendInfo;
	let fileid = '';
	let chunkIndex = 0;
	let retries = 0;
	let cumulate: Buffer[] = [];
	let prefixHash = crypto.createHash('sha1');

	// cumulate_sha1_list 依赖已完成分片的累计摘要，分片必须按序推进
	while (chunkIndex * chunkSize < total) {
		const start = chunkIndex * chunkSize;
		const end = Math.min(start + chunkSize, total);
		const chunk = buffer.subarray(start, end);
		const body = encodeSliceUploadReq({
			appId,
			seq: Date.now(),
			fromUid: uid,
			ukey: currentUkey,
			rangeStart: start,
			rangeEnd: end - 1,
			rangeSha1: crypto.createHash('sha1').update(chunk).digest(),
			cumulateSha1List: cumulate,
			data: chunk,
			extendType: currentExtendType,
			extendInfo: currentExtendInfo
		});
		let rsp: SliceUploadRsp | undefined;
		let error = '';
		try {
			const response = await axios({
				method: 'post',
				url: `https://${domain}/sliceupload`,
				headers: { 'Content-Type': 'application/octet-stream', 'User-Agent': UA },
				data: body,
				responseType: 'arraybuffer',
				validateStatus: () => true,
				timeout: 60000
			});
			try {
				// HTTP 非 200 时响应体仍可能是合法 protobuf 业务错误，按协议解析
				rsp = decodeSliceUploadRsp(Buffer.from(response.data));
			} catch (err: any) {
				error = response.status < 200 || response.status >= 300
					? `分片上传失败: HTTP ${response.status}`
					: `分片上传响应解析失败: ${err?.message || err}`;
			}
		} catch (err: any) {
			error = `分片上传失败: ${err?.message || err}`;
		}
		if (error || !rsp) {
			retries++;
			if (retries <= 3) continue;
			return { fileid, extendType: currentExtendType, extendInfo: currentExtendInfo, error: error || '分片上传失败' };
		}
		if (rsp.retcode !== 0) {
			// retrytype: 0=不重试 1=重试本片 2=整文件从头传
			if (rsp.retryable && rsp.retrytype === 1 && retries < 3) {
				retries++;
				continue;
			}
			if (rsp.retryable && rsp.retrytype === 2 && retries < 3) {
				retries++;
				chunkIndex = 0;
				cumulate = [];
				prefixHash = crypto.createHash('sha1');
				continue;
			}
			return { fileid, extendType: currentExtendType, extendInfo: currentExtendInfo, error: rsp.retmsg || `分片上传失败: ${rsp.retcode}` };
		}
		if (rsp.fileid) fileid = rsp.fileid;
		if (rsp.ukeyUpdated && rsp.ukey) currentUkey = rsp.ukey;
		if (rsp.extendType > 0) currentExtendType = rsp.extendType;
		if (rsp.extendInfo && rsp.extendInfo.length > 0) currentExtendInfo = rsp.extendInfo;
		prefixHash.update(chunk);
		cumulate.push(prefixHash.copy().digest());
		chunkIndex++;
		retries = 0;
	}
	return { fileid, extendType: currentExtendType, extendInfo: currentExtendInfo };
}

/**
 * qzoneUploadTrpc | trpc 上传空间图床
 * 流程：ApplyBatch 申请批次 → HandleProcess 100 取上传配置 → sliceupload 分片 → HandleProcess 103 状态同步 → FinishBatch 提交统计
 * @param account 账号对象
 * @param base64 图片的base64字符串
 * @returns 上传结果对象（附加 batch_id 与 album_id 供 trpc 发布使用）
 */
export async function qzoneUploadTrpc(account: any, base64: string): Promise<any> {
	console.log('[Adapter][qzone][qzoneUploadTrpc]', `trpc上传空间图床-${account.aid}`);
	try {
		const uid = String(account.uid);
		const buffer = Buffer.from(base64.replace(/^data:[^,]*,/, ''), 'base64');
		if (!buffer.length) return { error: '图片数据为空' };
		const beginTime = Math.floor(Date.now() / 1000);

		// 1. 申请上传批次（返回 batch_id 与 album_id）
		const apply = await trpcPost(account, 'trpc.qzone.media_upload_logic.BatchUpload/ApplyBatch', '0x9773', 1, {
			userId: uid,
			batchNum: 1,
			photoNum: 1,
			videoNum: 0,
			bizType: 1,
			qzoneAlbumType: 7
		}, true);
		if (apply?.retcode !== 0) {
			return { error: apply?.message || '申请上传批次失败' };
		}
		const applyData = apply?.data || {};
		const batchId = applyData.batch_id ?? '';
		const albumId = applyData.album_id ?? '';

		// 2. HandleProcess 100 获取上传配置
		let width = 0;
		let height = 0;
		let ext = 'jpg';
		try {
			const size = imageSize(buffer);
			width = size.width || 0;
			height = size.height || 0;
			if (size.type) ext = size.type === 'jpeg' ? 'jpg' : size.type;
		} catch {
			// 尺寸识别失败不阻断上传，由服务端校验
		}
		const now = Date.now();
		const fileInfo = {
			size: buffer.length,
			sha1: crypto.createHash('sha1').update(buffer).digest('hex'),
			md5: crypto.createHash('md5').update(buffer).digest('hex'),
			fileName: `${now}.${ext}`,
			fileType: { class: 1 },
			width,
			height,
			time: Math.floor(now / 1000),
			isOriginal: true
		};
		const config = await trpcPost(account, 'trpc.qqntv2.richmedia/HandleProcess', '0x12a9', 100, {
			head: {
				commonHead: { requestId: String(now), cmd: 100 },
				scene: { sceneType: 5, businessType: 1, appType: 14 },
				clientMeta: { agentType: 4 }
			},
			uploadReq: { uploadInfo: [{ fileInfo, subType: 0 }] }
		}, true);
		const configData = config?.data || {};
		const uploadRsp = configData.upload_rsp || configData.uploadRsp || {};
		const uploadCtrl = uploadRsp.upload_ctrl || uploadRsp.uploadCtrl || {};
		const configHeadCode = configData.head?.ret_code ?? configData.head?.retCode ?? 0;
		if (config?.retcode !== 0 || configHeadCode !== 0) {
			return { error: config?.message || '获取上传配置失败' };
		}
		const ukey = uploadRsp.ukey ?? uploadRsp.uKey ?? '';
		const domain = String(uploadRsp.domain || 'multimedia.nt.qq.com.cn').replace(/^https?:\/\//, '').replace(/\/+$/, '');
		const storeAppId = uploadRsp.store_app_id ?? uploadRsp.storeAppId ?? uploadRsp.appid ?? uploadRsp.appId ?? uploadCtrl.store_app_id ?? uploadCtrl.storeAppId;
		const extendType = Number(uploadRsp.extend_type ?? uploadRsp.extendType ?? 0);
		const extendInfoRaw = uploadRsp.extend_info ?? uploadRsp.extendInfo;
		const extendInfo = typeof extendInfoRaw === 'string' && extendInfoRaw
			? Buffer.from(extendInfoRaw, 'base64')
			: Array.isArray(extendInfoRaw) ? Buffer.from(extendInfoRaw) : undefined;
		const bizTransInfo = uploadRsp.biz_trans_info ?? uploadRsp.bizTransInfo;
		if (!ukey) return { error: '获取上传配置失败：缺少 ukey' };
		if (storeAppId === undefined || storeAppId === null) return { error: '获取上传配置失败：缺少 storeAppId' };

		// 3. sliceupload 逐片上传图片字节
		const upload = await qzoneSliceUpload(
			buffer,
			uid,
			ukey,
			domain,
			Number(storeAppId),
			Number(uploadCtrl.part_data_size ?? uploadCtrl.partDataSize ?? 1048576),
			extendType,
			extendInfo
		);
		if (upload.error) return { error: upload.error };
		const fileUuid = upload.fileid || uploadRsp.file_uuid || uploadRsp.fileUuid || '';
		if (!fileUuid) return { error: '分片上传完成但未返回文件 ID' };

		// 4. HandleProcess 103 上传状态同步
		const channelInfo: Record<string, any> = {};
		if (upload.extendType > 0) channelInfo.extendType = upload.extendType;
		if (upload.extendInfo && upload.extendInfo.length > 0) channelInfo.extendInfo = upload.extendInfo.toString('base64');
		const syncReq: Record<string, any> = {
			indexNode: { fileUuid },
			uploadStatus: 2
		};
		if (Object.keys(channelInfo).length > 0) syncReq.uploadChannelInfo = channelInfo;
		const bizTransInfoList = Array.isArray(bizTransInfo) ? bizTransInfo : bizTransInfo ? [bizTransInfo] : [];
		if (bizTransInfoList.length > 0) syncReq.bizTransInfo = bizTransInfoList;
		const sync = await trpcPost(account, 'trpc.qqntv2.richmedia/HandleProcess', '0x12a9', 103, {
			head: {
				commonHead: { requestId: String(Date.now()), cmd: 103 },
				scene: { sceneType: 5, businessType: 1, appType: 14 },
				clientMeta: { agentType: 4 }
			},
			uploadStatusSyncReq: syncReq
		}, true);
		const syncData = sync?.data || {};
		const syncRsp = syncData.upload_status_sync_rsp || syncData.uploadStatusSyncRsp || syncData;
		const syncHeadCode = syncData.head?.ret_code ?? syncData.head?.retCode ?? 0;
		if (sync?.retcode !== 0 || syncHeadCode !== 0) {
			return { error: sync?.message || '上传状态同步失败' };
		}

		// 5. 完成上传批次（提交上传统计）
		const finishTime = Math.floor(Date.now() / 1000);
		const finish = await trpcPost(account, 'trpc.qzone.media_upload_logic.BatchUpload/FinishBatch', '0x9774', 1, {
			userId: uid,
			albumId: albumId || '',
			batchId: String(batchId),
			clientKey: `${uid}_${uid}`,
			beginUploadTime: beginTime,
			finishUploadTime: finishTime,
			uploadSize: buffer.length,
			succPhotoNum: 1,
			succVideoNum: 0,
			bizType: 1
		}, true);
		if (finish?.retcode !== 0 || (finish?.data?.ret !== undefined && finish?.data?.ret !== 0)) {
			return { error: finish?.message || '完成上传批次失败' };
		}

		// 6. 解析媒体结果透传：biz_trans_info 可能是 JSON 或 base64 包装
		const bizTransInfoRaw = syncRsp.biz_trans_info ?? syncRsp.bizTransInfo;
		const resultBizTransInfo = Array.isArray(bizTransInfoRaw) ? bizTransInfoRaw : bizTransInfoRaw ? [bizTransInfoRaw] : [];
		const media: Record<string, any> = { ...syncRsp };
		for (const item of resultBizTransInfo) {
			try {
				const text = typeof item === 'string' ? item.trim() : JSON.stringify(item);
				const decoded = text.startsWith('{') || text.startsWith('[') ? text : Buffer.from(text, 'base64').toString('utf8').trim();
				if (decoded.startsWith('{') || decoded.startsWith('[')) Object.assign(media, JSON.parse(decoded));
			} catch {
				// 非 JSON 透传内容按原样交给发布接口
			}
		}
		return {
			batch_id: batchId,
			album_id: albumId || media.album_id || media.albumid || '',
			lloc: media.lloc,
			sloc: media.sloc,
			width: media.width ?? width,
			height: media.height ?? height,
			type: media.type,
			url: media.url ?? media.pre,
			biz_trans_info: resultBizTransInfo.length > 0 ? resultBizTransInfo : undefined
		};
	} catch (err: any) {
		return { error: err.message || err };
	}
}

/**
 * qzonePublishTrpc | trpc 发布动态（说说/图片）
 * @param account 账号对象
 * @param text 说说内容文本
 * @param pics 图片信息对象数组（qzoneUploadTrpc 的上传结果）
 * @param flags 权限 flag 数组，默认 [5]
 * @returns 发布结果响应数据
 */
export async function qzonePublishTrpc(account: any, text: string, pics: any[] = [], flags: number[] = [5]): Promise<any> {
	console.log('[Adapter][qzone][qzonePublishTrpc]', `trpc发布动态-${account.aid}`);
	try {
		// 账号基本信息
		const uid = account.uid;
		const now = Math.floor(Date.now() / 1000);
		const batchId = pics[0]?.batch_id || now;

		// 组装 feed 结构（字段样本来自抓包文档）
		const data = {
			feed: {
				cell_common: {
					time: now,
					client_key: `${uid}_${now}_0`,
					feed_type: 1,
					feed_sub_type: 1,
					union_id: {
						feed_id: '000000000000000000000000'
					},
					feed_biz_type: 0
				},
				cell_user_info: {
					user: {
						uin: uid,
						uid: '',
						nick: ''
					}
				},
				cell_summary: {
					summary: [
						{
							content: text || '',
							type: 0
						}
					]
				},
				cell_permission: {
					right: {
						flag: flags
					}
				},
				cell_media: {
					media_items: pics.map(i => ({
						type: 1,
						batch_id: String(batchId),
						upload_time: now,
						image: Array.isArray(i.biz_trans_info) && i.biz_trans_info.length > 0
							? (i.biz_trans_info.length === 1 ? i.biz_trans_info[0] : i.biz_trans_info)
							: i.biz_trans_info || {
								album_id: i.album_id || i.albumid,
								lloc: i.lloc,
								sloc: i.sloc,
								width: i.width,
								height: i.height,
								type: i.type
							}
					})),
					upload_num: pics.length,
					batch_id: batchId,
					album_id: pics[0]?.album_id || pics[0]?.albumid || ''
				}
			},
			from: 3
		};
		return await trpcPost(account, 'trpc.qzone.feeds_writer.FeedsWriter/PublishFeed', '0x9775', 1, data);
	} catch (err: any) {
		return { error: err.message || err };
	}
}

/**
 * qzoneDeleteTrpc | trpc 删除动态
 * @param account 账号对象
 * @param unionId 目标动态的 union_id 对象（来自动态列表接口）
 * @returns 删除结果响应数据
 */
export async function qzoneDeleteTrpc(account: any, unionId: any): Promise<any> {
	console.log('[Adapter][qzone][qzoneDeleteTrpc]', `trpc删除动态-${account.aid}`);
	try {
		return await trpcPost(account, 'trpc.qzone.feeds_writer.FeedsWriter/DeleteFeed', '0x998d', 0, {
			union_id: unionId
		});
	} catch (err: any) {
		return { error: err.message || err };
	}
}

/**
 * qzonePlusTrpc ｜ trpc 封装：上传+发布
 * @param account 账号对象
 * @param content 帖子内容（images 为附件 ID）
 * @param loadImage 按附件 ID 读取 base64 的函数
 * @returns 发布结果
 */
export async function qzonePlusTrpc(account: any, content: { text: string, images: string[] }, loadImage: (id: string) => Promise<string>) {
	console.log('[Adapter][qzone][qzonePlusTrpc]', `trpc封装-${account.aid}`);
	try {
		// 检查在线
		const stat = await qzoneStat(account);
		if (stat.code !== 0) {
			account = await qqCookies(account);
		}
		const pics = [];
		if (content.images && content.images.length > 0) {
			for (const imageId of content.images) {
				// 逐张读取并上传，避免一次性把所有图片转成 base64 常驻内存
				const base64 = await loadImage(imageId);
				pics.push(await qzoneUploadTrpc(account, base64));
			}
		}
		const data = await qzonePublishTrpc(account, content.text, pics);
		// trpc 响应：retcode 为 0 表示成功（union_id 可用于 trpc 删除动态）
		if (data.error || data.retcode !== 0) {
			return { platform: 'qzone', status: 'error', message: data };
		}
		return {
			platform: 'qzone',
			status: 'success',
			data,
			union_id: data?.data?.feed?.cell_common?.union_id
		};
	} catch (error: any) {
		return { platform: 'qzone', status: 'error', message: error.message };
	}
}
