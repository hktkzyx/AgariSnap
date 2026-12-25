import { afterEach, expect, it, vi } from 'vitest'
import { checkService } from './recognition'
import { customService, service } from './service'

afterEach(() => vi.unstubAllGlobals())

it('自建版默认使用站内接口，无需配置外部服务', () => {
  expect(service.value).toEqual({ base:'/api', useLogin:false })
})

it.each([
  [' https://API.example.org/ ', 'https://api.example.org/api'],
  ['https://example.org/api/', 'https://example.org/api'],
  ['https://example.org:8443/mahjong', 'https://example.org:8443/mahjong/api'],
  ['https://example.org/p/api/recognize', 'https://example.org/p/api'],
])('规范化服务地址 %s', (input, base) => {
  const config = customService(input,true)
  expect(config).toEqual({ base, useLogin:true })
  expect(customService(config.base,true)).toEqual(config)
})

it.each(['', 'http://example.org', '/api', '//example.org', 'javascript:void(0)',
  'https://me:secret@example.org', 'https://example.org?key=secret', 'https://example.org/#login',
  'https://example.org/path with space', 'https:///example.org',
])('拒绝无效地址和凭据 %s', input => {
  expect(() => customService(input,false)).toThrow('HTTPS')
})

it.each([true,false])('测试连接仅发 GET，按选择使用登录状态 %s', async useLogin => {
  const mock = vi.fn(async () => Response.json({status:'ok',recognition_ready:true}))
  vi.stubGlobal('fetch', mock)
  const target = customService('https://example.org',useLogin)
  await checkService(target,new AbortController().signal)
  expect(mock).toHaveBeenCalledWith('https://example.org/api/health',expect.objectContaining({
    method:'GET', body:undefined, credentials:useLogin?'include':'same-origin',
    redirect:'manual', cache:'no-store', referrerPolicy:'no-referrer',
  }))
  expect(service.value?.base).toBe('/api')
})

it('区分登录失效、协议不匹配和未加载模型', async () => {
  const mock = vi.fn()
    .mockResolvedValueOnce(new Response('login',{status:401}))
    .mockResolvedValueOnce(Response.json({status:'ok'}))
    .mockResolvedValueOnce(Response.json({status:'ok',recognition_ready:false}))
  vi.stubGlobal('fetch', mock)
  const run = () => checkService(customService('https://example.org',true),new AbortController().signal)
  await expect(run()).rejects.toThrow('登录')
  await expect(run()).rejects.toThrow('不兼容')
  await expect(run()).rejects.toThrow('模型尚未就绪')
})
