// lib/render.ts
// 渲染模块：DraftContent → 结构化模型 → HTML 输出或 satori+resvg 出图，配置 RENDER_URL 时转发外部渲染服务
import { readFile } from 'fs/promises'
import path from 'path'
import axios from 'axios'
import satori from 'satori'
import QRCode, { QRCodeToDataURLOptions } from 'qrcode'
import mustache from 'mustache'
import { imageSize } from 'image-size'
import { Resvg } from '@resvg/resvg-js'
import { saveFile } from '@/lib/storage'

export type OutputType = 'base64' | 'buffer' | 'base64Array' | 'html'

export interface LinkCard {
  type: string
  title: string
  description: string
  icon: string
  link: string
  qr?: string
}

export type InlineItem =
  | { kind: 'text'; text: string }
  | { kind: 'image'; src: string }
  | { kind: 'face'; id: string }
  | { kind: 'file'; name: string }
  | { kind: 'unsupported'; rawType: string }

export type Block =
  | { kind: 'image'; src: string }
  | { kind: 'card'; card: LinkCard }
  | { kind: 'bubble'; inline: InlineItem[] }

export interface RenderModel {
  userid: string
  nickname: string
  time: string
  footLeftHint: string
  footRightHint: string
  blocks: Block[]
}

export interface DraftContent {
  userid: string
  nickname: string
  foot_left_hint?: string
  foot_right_hint?: string
  list: any[][]
}

const QR_OPTIONS: QRCodeToDataURLOptions = {
  errorCorrectionLevel: 'M',
  type: 'image/png',
}

// parseCard | 解析 QQ 卡片消息（json 类型）成统一的卡片结构；失败时返回 null 退回普通气泡
async function parseCard(raw: string): Promise<LinkCard | null> {
  let data: any
  try {
    data = JSON.parse(raw)
  } catch {
    return null
  }
  const meta = data?.meta
  const card: Partial<LinkCard> = {}
  if (data?.prompt) {
    const match = String(data.prompt).match(/\[(.*?)\](.*)/)
    if (match) {
      card.type = match[1]
      card.title = match[2].trim()
    }
  }
  if (meta?.miniapp) {
    card.icon = meta.miniapp.sourcelogo || meta.miniapp.tagIcon || ''
    card.title = meta.miniapp.title || card.title
    card.description = data.desc || meta.miniapp.source || ''
    card.link = meta.miniapp.jumpUrl || meta.miniapp.pcJumpUrl || ''
  } else if (meta?.detail_1) {
    card.icon = meta.detail_1.icon || ''
    card.title = meta.detail_1.desc || card.title
    card.description = meta.detail_1.title || ''
    card.link = meta.detail_1.qqdocurl || meta.detail_1.url || ''
  } else if (meta?.news) {
    card.icon = meta.news.tagIcon || meta.news.preview || ''
    card.title = meta.news.title || card.title
    card.description = meta.news.desc || ''
    card.link = meta.news.jumpUrl || ''
    if (meta.news.tag) card.type = `${meta.news.tag}分享`
  } else if (meta?.contact) {
    card.icon = meta.contact.avatar || ''
    card.title = meta.contact.nickname || card.title
    card.description = meta.contact.contact || ''
    card.link = meta.contact.jumpUrl || ''
    card.type = meta.contact.tag
  } else {
    return null
  }

  if (card.type === '推荐好友') {
    const match = String(card.description || '').match(/：(.*)/)
    if (match) card.link = `https://mp.qzone.qq.com/u/${match[1]}`
  }
  if (card.link && !/^(http|miniapp|mqqapi)/.test(card.link)) {
    card.link = `https://${card.link}`
  }
  if (card.link && /^mqqapi/.test(card.link)) {
    card.link = 'nolink://'
  }

  if (card.link && card.link !== 'nolink://') {
    try {
      const url = new URL(card.link)
      // b23.tv 的短链参数只影响跳转统计，去掉后二维码更稳定，也让 href 与二维码一致
      if (url.hostname === 'b23.tv') {
        url.search = ''
        card.link = url.toString()
      }
      card.qr = await QRCode.toDataURL(url.toString(), QR_OPTIONS)
    } catch {
      card.qr = undefined
    }
  }

  return {
    type: card.type || '',
    title: card.title || '',
    description: card.description || '',
    icon: card.icon || '',
    link: card.link || 'nolink://',
    qr: card.qr,
  }
}

function formatTime(ts: number): string {
  // 与旧实现保持一致：按 UTC+8 展示，格式化成不带时区后缀的本地时间
  return new Date(ts + 8 * 60 * 60 * 1000).toISOString().slice(0, 19).replace('T', ' ')
}

function cacherUrl(): string {
  return process.env.CACHER_URL || ''
}

function toInline(msgs: any[]): InlineItem[] {
  return msgs.map((msg): InlineItem => {
    switch (msg.type) {
      case 'text':
        return { kind: 'text', text: String(msg.data?.text ?? '') }
      case 'image':
        return { kind: 'image', src: `${cacherUrl()}${msg.data?.url ?? ''}` }
      case 'face':
        return { kind: 'face', id: String(msg.data?.id ?? '') }
      case 'file':
        return { kind: 'file', name: String(msg.data?.file ?? '') }
      default:
        return { kind: 'unsupported', rawType: String(msg.type) }
    }
  })
}

async function buildModel(content: DraftContent, ts: number): Promise<RenderModel> {
  const blocks: Block[] = []
  const list = Array.isArray(content.list) ? content.list : []
  for (const msgs of list) {
    if (!Array.isArray(msgs) || msgs.length === 0) continue
    if (msgs.length === 1 && msgs[0]?.type === 'image') {
      blocks.push({ kind: 'image', src: `${cacherUrl()}${msgs[0].data?.url ?? ''}` })
      continue
    }
    if (msgs.length === 1 && msgs[0]?.type === 'json') {
      const card = await parseCard(String(msgs[0].data?.data ?? ''))
      if (card) {
        blocks.push({ kind: 'card', card })
        continue
      }
      // 解析失败退回气泡，避免整张图渲染失败
      blocks.push({ kind: 'bubble', inline: [{ kind: 'unsupported', rawType: 'json' }] })
      continue
    }
    blocks.push({ kind: 'bubble', inline: toInline(msgs) })
  }
  return {
    userid: content.userid ?? '',
    nickname: content.nickname ?? '',
    time: formatTime(ts),
    footLeftHint: content.foot_left_hint ?? '发表于 ',
    footRightHint: content.foot_right_hint ?? 'by FlowHub',
    blocks,
  }
}

const ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
}

function escapeHtml(input: string): string {
  return input.replace(/[&<>"']/g, (ch) => ESCAPES[ch])
}

function inlineHtml(block: Extract<Block, { kind: 'bubble' }>): string {
  let contents = ''
  for (const item of block.inline) {
    switch (item.kind) {
      case 'text':
        contents += `<span data-type="text">${escapeHtml(item.text)}</span>`
        break
      case 'image':
        contents += `<img src="${escapeHtml(item.src)}" data-type="image"/>`
        break
      case 'face':
        contents += `<img src="https://hitfun.top/face/${escapeHtml(item.id)}.png" class="cqface" onerror="this.src='https://hitfun.top/face/284.png';" data-type="face"/>`
        break
      case 'file':
        contents += `<span class="unsupported" data-type="file">[文件]${escapeHtml(item.name)}</span>`
        break
      case 'unsupported':
        contents += `<span class="unsupported" data-type="${escapeHtml(item.rawType)}">不支持的类型：${escapeHtml(item.rawType)}</span>`
        break
    }
  }
  return contents
}

function itemsToHtml(model: RenderModel): string {
  let chtml = ''
  model.blocks.forEach((block, index) => {
    const i = index + 1
    if (block.kind === 'image') {
      // CACHER_URL 前缀在 buildModel 里已经拼好，这里只负责输出
      chtml += `<img class="list-${i}" src="${escapeHtml(block.src)}" data-type="image"/>`
      return
    }
    if (block.kind === 'card') {
      const { card } = block
      chtml += `<a class="list-${i} link-card" href="${escapeHtml(card.link || 'nolink://')}" target="_blank" rel="noopener noreferrer" data-type="json">`
      chtml += `<div class="card-content">`
      chtml += `<img src="${escapeHtml(card.icon)}" alt="图标" class="card-img" data-type="icon" onerror="this.style.display='none'">`
      chtml += `<div class="card-text"><p class="card-title">${escapeHtml(card.title)}</p><p class="card-description">${escapeHtml(card.description)}</p></div>`
      if (card.qr) {
        chtml += `<img class="card-img" data-type="qr" src="${card.qr}" onerror="this.style.display='none'"/>`
      }
      chtml += `</div>`
      chtml += `<div class="card-footer"><span>${escapeHtml(card.type)}</span></div>`
      chtml += `</a>`
      return
    }
    chtml += `<div class="list-${i}" data-type="normal">${inlineHtml(block)}</div>`
  })
  return chtml
}

function renderHtml(template: string, model: RenderModel): string {
  return mustache.render(template, {
    userid: model.userid,
    nickname: model.nickname,
    time: model.time,
    foot_left_hint: model.footLeftHint,
    foot_right_hint: model.footRightHint,
    chtml: itemsToHtml(model),
  })
}

interface FontFace {
  name: string
  data: ArrayBuffer
  weight: 400
  style: 'normal'
}

// Noto Sans SC 的兜底地址（可变字重 TTF，satori 取默认实例）
const NOTO_URL =
  'https://cdn.jsdelivr.net/gh/google/fonts@main/ofl/notosanssc/NotoSansSC%5Bwght%5D.ttf'

// 阿里巴巴普惠体 3.0 65 Medium（永久免费商用），jsDelivr 的 npm 镜像，ttf 兼容性最好
const ALIBABA_URL =
  'https://cdn.jsdelivr.net/npm/alibabapuhuiti-3-65-medium@1.0.0/AlibabaPuHuiTi-3-65-Medium.ttf'

const FONT_FILES: Array<{ file: string; name: string; urlEnv: string; fallbackUrl?: string }> = [
  {
    file: 'AlibabaPuHuiTi-3-65-Medium.ttf',
    name: 'AlibabaPuHuiTi-3-65-Medium',
    urlEnv: 'FONT_ALIBABA_URL',
    fallbackUrl: ALIBABA_URL,
  },
  { file: 'NotoSansSC-Regular.ttf', name: 'Noto Sans SC', urlEnv: 'FONT_NOTO_URL', fallbackUrl: NOTO_URL },
]

let fontCache: FontFace[] | null = null

function toArrayBuffer(buf: Buffer): ArrayBuffer {
  return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer
}

async function loadFace(file: string, url?: string): Promise<Buffer | null> {
  try {
    return await readFile(path.join(process.cwd(), 'fonts', file))
  } catch {
    if (!url) return null
    try {
      console.log(`[Render][fonts] 本地缺少 ${file}，改为远程下载`)
      const res = await axios.get<ArrayBuffer>(url, {
        responseType: 'arraybuffer',
        timeout: 60000,
        maxContentLength: 40 * 1024 * 1024,
      })
      return Buffer.from(res.data)
    } catch (error) {
      console.warn(`[Render][fonts] 字体下载失败: ${file}`, (error as Error).message)
      return null
    }
  }
}

async function loadFonts(): Promise<FontFace[]> {
  if (fontCache) return fontCache
  const faces: FontFace[] = []
  for (const { file, name, urlEnv, fallbackUrl } of FONT_FILES) {
    const buf = await loadFace(file, process.env[urlEnv] || fallbackUrl)
    if (!buf) continue
    faces.push({ name, data: toArrayBuffer(buf), weight: 400, style: 'normal' })
  }
  if (faces.length === 0) {
    throw new Error('fonts/ 下没有可用字体，且远程下载失败，无法进行 satori 渲染')
  }
  fontCache = faces
  return fontCache
}

interface LoadedImage {
  dataUri: string
  width: number
  height: number
}

const imageCache = new Map<string, LoadedImage | null>()

async function loadImage(src: string, timeout = 8000): Promise<LoadedImage | null> {
  if (imageCache.has(src)) return imageCache.get(src) ?? null
  try {
    const res = await axios.get<ArrayBuffer>(src, {
      responseType: 'arraybuffer',
      timeout,
      maxContentLength: 20 * 1024 * 1024,
    })
    const buf = Buffer.from(res.data)
    const mime = String(res.headers['content-type'] || 'image/png').split(';')[0]
    const size = imageSize(buf)
    if (!size.width || !size.height) throw new Error('无法识别图片尺寸')
    const loaded: LoadedImage = {
      dataUri: `data:${mime};base64,${buf.toString('base64')}`,
      width: size.width,
      height: size.height,
    }
    imageCache.set(src, loaded)
    return loaded
  } catch (error) {
    console.warn(`[Render][assets] 图片加载失败，跳过: ${src}`, (error as Error).message)
    imageCache.set(src, null)
    return null
  }
}

// satori 会把图片嵌进 SVG 再交给 resvg，嵌套 SVG 支持不稳，先自己栅格化成位图
async function loadSvgImage(src: string, height: number): Promise<LoadedImage | null> {
  const key = `${src}@${height}`
  if (imageCache.has(key)) return imageCache.get(key) ?? null
  try {
    const res = await axios.get<string>(src, {
      responseType: 'text',
      timeout: 8000,
      maxContentLength: 10 * 1024 * 1024,
    })
    const svg = String(res.data)
    if (!svg.includes('<svg')) throw new Error('不是 SVG')
    const png = Buffer.from(
      new Resvg(svg, { fitTo: { mode: 'height', value: height } }).render().asPng(),
    )
    const size = imageSize(png)
    const loaded: LoadedImage = {
      dataUri: `data:image/png;base64,${png.toString('base64')}`,
      width: size.width ?? height,
      height: size.height ?? height,
    }
    imageCache.set(key, loaded)
    return loaded
  } catch (error) {
    console.warn(`[Render][assets] SVG 加载失败，跳过: ${src}`, (error as Error).message)
    imageCache.set(key, null)
    return null
  }
}

// 样式数值是模板远程 CSS（eo.hitfun.top）原始 px 的 2 倍：原模板 4in + scale(2) 出 768px 图，satori 不模拟 transform
const SCALE = 2
const WIDTH = 4 * 96 * SCALE

const styles = {
  container: {
    width: WIDTH,
    minHeight: 4 * 96 * SCALE,
    padding: 20 * SCALE,
    borderRadius: 10 * SCALE,
    backgroundColor: '#f2f2f2',
    display: 'flex',
    flexDirection: 'column',
    boxSizing: 'border-box',
  },
  header: { display: 'flex', alignItems: 'center' },
  avatar: {
    width: 50 * SCALE,
    height: 50 * SCALE,
    borderRadius: 25 * SCALE,
    marginRight: 10 * SCALE,
    boxShadow: `0 0 ${10 * SCALE}px rgba(0,0,0,0.3)`,
    display: 'flex',
  },
  headerText: { display: 'flex', flexDirection: 'column', flexGrow: 1, minWidth: 0 },
  h1: {
    fontSize: 24 * SCALE,
    margin: 0,
    maxWidth: (4 * 96 - 100) * SCALE,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
    lineHeight: 1.375,
  },
  h2: { fontSize: 12 * SCALE, margin: 0, lineHeight: 1.42 },
  content: {
    marginTop: 20 * SCALE,
    minHeight: (4 * 96 - 140) * SCALE,
    display: 'flex',
    flexDirection: 'column',
    width: '100%',
  },
  bubble: {
    backgroundColor: '#fff',
    padding: 7 * SCALE,
    borderRadius: 10 * SCALE,
    fontSize: 16 * SCALE,
    lineHeight: 1.5,
    wordBreak: 'break-word',
    maxWidth: '100%',
    alignSelf: 'flex-start',
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    marginBottom: 10 * SCALE,
  },
  bubbleText: {
    whiteSpace: 'pre-wrap',
    fontSize: 16 * SCALE,
    lineHeight: 1.5,
    marginTop: -2 * SCALE,
    display: 'flex',
  },
  // .content > div > * 里图片的规则：display block + margin 5px + max-width calc(100% - 10px)
  bubbleImage: {
    display: 'block',
    margin: 5 * SCALE,
    borderRadius: 10 * SCALE,
  },
  // .unsupported::after 提示行
  unsupportedNote: {
    display: 'block',
    width: '100%',
    fontSize: 10 * SCALE,
    color: '#999',
    borderTop: `${1 * SCALE}px solid #f0f0f0`,
  },
  footer: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    width: '100%',
    fontSize: 0.8 * 16 * SCALE,
    lineHeight: 1.4,
    marginTop: 16 * SCALE,
    marginBottom: -16 * SCALE,
    color: 'rgba(102,102,102,0.33)',
  },
  footerLeft: {
    flexShrink: 1,
    minWidth: 0,
    wordBreak: 'break-word',
  },
  footerRight: { flexShrink: 0 },
  card: {
    backgroundColor: '#fff',
    borderRadius: 8 * SCALE,
    boxShadow: '0 4px 8px rgba(0,0,0,0.1)',
    display: 'flex',
    flexDirection: 'column',
    marginBottom: 10 * SCALE,
    overflow: 'hidden',
    width: '100%',
    maxWidth: '100%',
  },
  cardContent: {
    padding: 12 * SCALE,
    display: 'flex',
    alignItems: 'center',
  },
  cardIcon: {
    width: 50 * SCALE,
    height: 50 * SCALE,
    borderRadius: 14 * SCALE,
    marginRight: 15 * SCALE,
    boxShadow: '0 4px 8px rgba(0,0,0,0.2)',
  },
  cardQr: {
    width: 64 * SCALE,
    height: 64 * SCALE,
    borderRadius: 14 * SCALE,
    marginLeft: 'auto',
  },
  cardText: {
    display: 'flex',
    flexDirection: 'column',
    overflow: 'hidden',
    flexGrow: 1,
  },
  cardTitle: {
    fontSize: 14 * SCALE,
    color: '#333',
    fontWeight: 700,
    lineHeight: 1.4,
    margin: `0 0 ${5 * SCALE}px 0`,
  },
  cardDescription: {
    fontSize: 12 * SCALE,
    color: '#666',
    display: '-webkit-box',
    WebkitLineClamp: 2,
    WebkitBoxOrient: 'vertical',
    overflow: 'hidden',
    lineHeight: 1.4,
    margin: 0,
  },
  cardFooter: {
    marginTop: 'auto',
    padding: `${4 * SCALE}px ${9 * SCALE}px`,
    fontSize: 10 * SCALE,
    color: '#999',
    borderTop: '1px solid #f0f0f0',
  },
} as const

// satori 接受类 React 的普通对象（type/props/children），不依赖 React；用 el() 构造节点避免 .tsx 后缀
type SatoriNode = {
  type: string
  props: {
    style?: Record<string, unknown>
    children?: unknown
    src?: string
    [key: string]: unknown
  }
}

function el(type: string, style: Record<string, unknown>, children?: unknown): SatoriNode {
  return { type, props: { style, children } }
}

function textEl(style: Record<string, unknown>, text: string): SatoriNode {
  return el('span', style, text)
}

function imgEl(src: string, style: Record<string, unknown>): SatoriNode {
  return { type: 'img', props: { style, src } }
}

// 内容区（.container 去掉 padding）里图片可用的最大宽度，对应 CSS 的 calc(100% - 10px)
const CONTENT_WIDTH = WIDTH - styles.container.padding * 2
const MAX_IMG_WIDTH = CONTENT_WIDTH - styles.bubble.padding * 2 - 10 * SCALE
const STANDALONE_IMG_WIDTH = CONTENT_WIDTH - 10 * SCALE
const MAX_IMG_HEIGHT = 300 * SCALE

function fitImage(w: number, h: number, maxWidth = MAX_IMG_WIDTH) {
  // 原模板整体 transform: scale(2)，图片的 CSS 像素要先放大 2 倍再套 max-width/max-height
  const scale = Math.min(SCALE, maxWidth / w, MAX_IMG_HEIGHT / h)
  return { width: Math.round(w * scale), height: Math.round(h * scale) }
}

function cardNode(card: LinkCard, icon?: string | null, qr?: string | null): SatoriNode {
  const children: SatoriNode[] = []
  if (icon) children.push(imgEl(icon, styles.cardIcon))
  const texts: SatoriNode[] = [el('div', styles.cardTitle, card.title)]
  if (card.description) texts.push(el('div', styles.cardDescription, card.description))
  children.push(el('div', styles.cardText, texts))
  if (qr) children.push(imgEl(qr, styles.cardQr))
  // 模板里卡片底部显示的是卡片类型（如 miniapp），不是链接地址
  return el('div', styles.card, [el('div', styles.cardContent, children), el('div', styles.cardFooter, card.type)])
}

// 文件 / 不支持的消息：正文 + .unsupported::after 那条灰字
function unsupportedNode(label: string, withNote: boolean): SatoriNode {
  const children: SatoriNode[] = [textEl({ ...styles.bubbleText, color: '#000' }, label)]
  if (withNote) children.push(el('div', styles.unsupportedNote, '暂不支持该类型消息'))
  return el('div', { display: 'flex', flexDirection: 'column', alignItems: 'stretch' }, children)
}

async function renderBlocks(model: RenderModel): Promise<SatoriNode[]> {
  const nodes: SatoriNode[] = []
  for (const block of model.blocks) {
    if (block.kind === 'image') {
      const img = await loadImage(block.src)
      if (!img) continue
      nodes.push(
        imgEl(img.dataUri, {
          ...fitImage(img.width, img.height, STANDALONE_IMG_WIDTH),
          borderRadius: 10 * SCALE,
          margin: `0 ${5 * SCALE}px ${5 * SCALE}px`,
        }),
      )
      continue
    }

    if (block.kind === 'card') {
      const card = block.card
      const [iconImg, qrImg] = await Promise.all([
        card.icon ? loadImage(card.icon) : Promise.resolve(null),
        Promise.resolve(card.qr ? { dataUri: card.qr } : null),
      ])
      nodes.push(cardNode(card, iconImg?.dataUri, qrImg?.dataUri))
      continue
    }

    const children: SatoriNode[] = []
    for (const item of block.inline) {
      switch (item.kind) {
        case 'text':
          children.push(textEl(styles.bubbleText, item.text))
          break
        case 'face': {
          // 和 HTML 渲染器保持一致：hitfun 表情图，加载失败退回 284（QQ 默认表情）
          const img =
            (await loadImage(`https://hitfun.top/face/${item.id}.png`)) ||
            (await loadImage('https://hitfun.top/face/284.png'))
          children.push(
            img
              ? imgEl(img.dataUri, { width: 32 * SCALE, height: 32 * SCALE })
              : textEl(styles.bubbleText, '[表情]'),
          )
          break
        }
        case 'file':
          children.push(unsupportedNode(`[文件]${item.name}`, true))
          break
        case 'unsupported':
          children.push(unsupportedNode(`不支持的类型：${item.rawType}`, true))
          break
        case 'image': {
          const img = await loadImage(item.src)
          if (!img) break
          children.push(
            imgEl(img.dataUri, {
              ...fitImage(img.width, img.height),
              ...styles.bubbleImage,
            }),
          )
          break
        }
      }
    }
    if (children.length > 0) nodes.push(el('div', styles.bubble, children))
  }
  return nodes
}

async function toTree(model: RenderModel): Promise<SatoriNode> {
  // satori 自己拉远程图片时经常算不出尺寸，这里统一预取并显式给宽高
  const [avatar, logo] = await Promise.all([
    loadImage(`https://q.qlogo.cn/headimg_dl?dst_uin=${encodeURIComponent(model.userid)}&spec=100`),
    // 模板右下角的 biligame 小图标是 86x16 的 SVG（CSS 未改尺寸），转成 2 倍位图
    loadSvgImage(
      'https://patchwiki.biligame.com/images/bluearchive/1/16/do9f9y9i8pp096f2a84vzv1kiwaxtf8.svg',
      16 * SCALE,
    ),
  ])
  const avatarNode: SatoriNode = avatar
    ? imgEl(avatar.dataUri, styles.avatar)
    : el('div', { ...styles.avatar, backgroundColor: '#ccc' })

  const headerNode = el('div', styles.header, [
    avatarNode,
    el('div', styles.headerText, [el('div', styles.h1, model.nickname), el('div', styles.h2, model.userid)]),
  ])

  // 与 models/template.html 一致：昵称 + 空格 + 左提示 + 时间，右侧图标带 foot_right_hint 作为 title
  const footerLeft = textEl(styles.footerLeft, `${model.nickname} ${model.footLeftHint}${model.time}`)
  const footerNode = el(
    'div',
    styles.footer,
    logo
      ? [footerLeft, imgEl(logo.dataUri, { ...styles.footerRight, width: logo.width, height: logo.height })]
      : [footerLeft],
  )

  return el('div', styles.container, [headerNode, el('div', styles.content, await renderBlocks(model)), footerNode])
}

async function renderPng(
  model: RenderModel,
  outputType: 'buffer' | 'base64' | 'base64Array',
): Promise<Buffer | string | string[]> {
  // 已废弃：保留空数组避免调用方崩溃
  if (outputType === 'base64Array') return []
  const fonts = await loadFonts()
  const svg = await satori(await toTree(model) as unknown as Parameters<typeof satori>[0], {
    width: WIDTH,
    fonts,
  })
  const png = new Resvg(svg, { fitTo: { mode: 'width', value: WIDTH } }).render().asPng()
  return outputType === 'base64' ? Buffer.from(png).toString('base64') : Buffer.from(png)
}

// 模板只有 html 输出与远程转发两条路径需要，本地出图不读它
async function loadTemplate(): Promise<string> {
  return readFile(path.join(process.cwd(), 'models', 'template.html'), 'utf-8')
}

export async function toRender(
  content: DraftContent,
  ts: number,
  outputType: OutputType = 'base64',
  att?: boolean,
): Promise<any> {
  const model = await buildModel(content, ts)

  // 1. HTML 输出：不启动任何渲染器
  if (outputType === 'html') {
    return renderHtml(await loadTemplate(), model)
  }

  // 2. 附件场景直接取 Buffer，省一次 base64 往返（走到这里 outputType 只剩三种图输出）
  const effective: 'buffer' | 'base64' | 'base64Array' = att ? 'buffer' : outputType

  let image: Buffer | string | string[]

  if (process.env.RENDER_URL) {
    // 外部渲染服务：协议不变，仍然只接受 base64 / base64Array / html
    const remoteType = effective === 'buffer' ? 'base64' : effective
    const data = {
      ...content,
      time: model.time,
      chtml: itemsToHtml(model),
    }
    const res = await axios.post(process.env.RENDER_URL, {
      template: await loadTemplate(),
      data,
      outputType: remoteType,
    })
    image = effective === 'buffer'
      ? Buffer.from(res.data.base64, 'base64')
      : res.data[effective]
  } else {
    image = await renderPng(model, effective)
  }

  // 3. 上传附件
  if (att) {
    const buffer = typeof image === 'string' ? Buffer.from(image, 'base64') : (image as Buffer)
    const attachment = await saveFile(`${ts}.png`, buffer, 'png', 'renderer')
    return attachment._id
  }
  return image
}
