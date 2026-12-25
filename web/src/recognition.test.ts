import { afterEach, expect, it, vi } from 'vitest'
import { recognize } from './recognition'

const crop = new Blob(['jpeg'],{ type:'image/jpeg' })
const run = () => recognize(crop,new AbortController().signal)
afterEach(() => { vi.unstubAllGlobals() })

it('每次只发一张裁图，主动重试更换 ID', async () => {
  const ids = new Set<string>()
  vi.stubGlobal('fetch',vi.fn(async (path:string, opts:RequestInit & {body:FormData}) => {
    expect(path).toBe('/api/recognize')
    expect(opts.cache).toBe('no-store')
    expect(opts.redirect).toBe('manual')
    const request_id = String(opts.body.get('request_id'))
    ids.add(request_id)
    expect(opts.body.getAll('image')).toHaveLength(1)
    return Response.json({ request_id, model_version:'test', tiles:[{
      box:[0,0,1,1], candidates:[{tile:'unknown',score:0.4}], flags:['low_confidence'],
    }] })
  }))
  expect((await run()).tiles[0].candidates[0].tile).toBe('unknown')
  await run()
  expect(ids.size).toBe(2)
})

it('拒绝不匹配的 ID 及越界框，保留手输路径', async () => {
  vi.stubGlobal('fetch',async () => Response.json({ request_id:'stale',model_version:'test',tiles:[] }))
  await expect(run()).rejects.toThrow('响应无效')
  vi.stubGlobal('fetch',async (_:string,{body}:{body:FormData}) => Response.json({
    request_id:body.get('request_id'),model_version:'test',tiles:[
      {box:[0,0,1.2,1],candidates:[{tile:'8p',score:0.8}],flags:[]},
    ],
  }))
  await expect(run()).rejects.toThrow('响应无效')
})

it.each([401,403,413,415,422,429,503])('错误 %i 不自动重发',async status => {
  const mock = vi.fn(async () => new Response('',{status}))
  vi.stubGlobal('fetch',mock)
  await expect(run()).rejects.toThrow()
  expect(mock).toHaveBeenCalledTimes(1)
})
