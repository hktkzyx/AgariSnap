import { isTile, type Face } from './tiles'
import { service, serviceCredentials, type Service } from './service'

export type Box = [number,number,number,number]
export interface Reading {
  box: Box
  candidates: {tile: Face; score: number}[]
  flags: ('disagreement' | 'low_confidence')[]
}
export interface Reply {
  request_id: string
  model_version: string
  tiles: Reading[]
  // Client-only transport metadata, kept out of the training sample.
  originChecked?: boolean
}
const validNumber = (x: number) => Number.isFinite(x) && x >= 0 && x <= 1

function validate(r: Reply, id: string) {
  if (r?.request_id !== id || typeof r.model_version !== 'string' || !Array.isArray(r.tiles)) return false
  let last = 0
  for (const t of r.tiles) {
    if (!t || !Array.isArray(t.box) || t.box.length !== 4 || !t.box.every(validNumber)
        || !Array.isArray(t.candidates) || !t.candidates.length || !Array.isArray(t.flags)) return false
    const [l, top, right, bottom] = t.box
    if (l >= right || top >= bottom || (l+right)/2 < last) return false
    last = (l+right)/2
    if (t.flags.some(f => !['disagreement','low_confidence'].includes(f))) return false
    if (t.candidates.some((c,i) => !c || (c.tile !== 'unknown' && !isTile(c.tile))
        || !validNumber(c.score) || (i > 0 && c.score > t.candidates[i-1].score))) return false
  }
  return true
}

const errors: Record<number,string> = {
  413: '图片太大，请缩小裁剪范围', 415: '仅支持 JPEG 裁图', 422: '图片无法解码，请重拍',
  429: '识别繁忙，请稍后重试', 503: '识别暂不可用，请稍后重试',
}
async function request(target: Service, endpoint: 'health' | 'recognize', signal: AbortSignal, body?: FormData) {
  const response = await fetch(target.base + '/' + endpoint, {
    method: body ? 'POST' : 'GET', body, signal, cache: 'no-store', redirect: 'manual',
    credentials: serviceCredentials(target), referrerPolicy: 'no-referrer',
  })
  if (response.status in errors) throw new Error(errors[response.status])
  if (response.type === 'opaqueredirect' || response.redirected || [401,403].includes(response.status)
    || response.headers.get('Content-Type')?.includes('text/html')) {
    throw new Error('登录已过期或未获授权，请前往服务登录')
  }
  if (!response.ok || !response.headers.get('Content-Type')?.includes('application/json')) {
    throw new Error('识别服务不可用，请核对服务地址')
  }
  return response
}

export async function checkService(target: Service, signal: AbortSignal) {
  const response = await request(target,'health',signal)
  const data = await response.json()
  if (data?.status !== 'ok' || typeof data.recognition_ready !== 'boolean') {
    throw new Error('响应与 AgariSnap 不兼容，请核对服务地址')
  }
  if (!data.recognition_ready) throw new Error('连接成功，识别模型尚未就绪')
}

export async function recognize(image: Blob, signal: AbortSignal): Promise<Reply> {
  const target = service.value
  if (!target) throw new Error('请先设置识别服务')
  const id = crypto.randomUUID()
  const body = new FormData()
  body.append('request_id',id)
  body.append('image',image,'tiles.jpg')
  const response = await request(target, 'recognize', signal, body)
  const data: Reply = await response.json()
  if (!validate(data,id)) throw new Error('识别响应无效，请重试')
  if (!data.tiles.length) throw new Error('未找到手牌，请靠近牌面重新拍摄')
  const originChecked = target.base !== '/api'
    && response.headers.get('AgariSnap-Feedback-Mode') === 'trusted-origin'
  return { request_id:id, model_version:data.model_version, tiles:data.tiles, originChecked }
}
