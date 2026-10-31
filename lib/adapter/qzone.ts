// lib/adapter/qzone.ts
import axios from 'axios';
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
 * qzoneUploadTrpc | trpc 上传空间图床
 * 流程：ApplyBatch 申请批次 → 原有 CGI 上传图片 → FinishBatch 提交统计
 * @param account 账号对象
 * @param base64 图片的base64字符串
 * @returns 上传结果对象（附加 batch_id 与 album_id 供 trpc 发布使用）
 */
export async function qzoneUploadTrpc(account: any, base64: string): Promise<any> {
	console.log('[Adapter][qzone][qzoneUploadTrpc]', `trpc上传空间图床-${account.aid}`);
	try {
		// 1. 申请上传批次（返回 batch_id 与 album_id）
		const apply = await trpcPost(account, 'trpc.qzone.media_upload_logic.BatchUpload/ApplyBatch', '0x9773', 1, {
			userId: String(account.uid),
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

		// 2. 调用原有 CGI 上传图片
		const result = await qzoneUpload(account, base64);
		if (result?.error) return result;

		// 3. 完成上传批次（提交上传统计）
		const now = Math.floor(Date.now() / 1000);
		const finish = await trpcPost(account, 'trpc.qzone.media_upload_logic.BatchUpload/FinishBatch', '0x9774', 1, {
			userId: String(account.uid),
			albumId: albumId || result?.albumid || '',
			batchId: String(batchId),
			clientKey: `${account.uid}_${account.uid}`,
			beginUploadTime: now,
			finishUploadTime: now,
			uploadSize: Math.floor(base64.length * 3 / 4),
			succPhotoNum: 1,
			succVideoNum: 0,
			bizType: 1
		}, true);
		if (finish?.retcode !== 0 || finish?.data?.ret !== 0) {
			return { error: finish?.message || '完成上传批次失败' };
		}

		// 4. 附加批次信息供 trpc 发布使用
		return { ...result, batch_id: batchId, album_id: albumId };
	} catch (err: any) {
		return { error: err.message || err };
	}
}

/**
 * qzonePublishTrpc | trpc 发布动态（说说/图片）
 * @param account 账号对象
 * @param text 说说内容文本
 * @param pics 图片信息对象数组（qzoneUpload 的上传结果）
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
						image: {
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
