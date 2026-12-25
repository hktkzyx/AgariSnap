import { shallowRef } from 'vue'

export const isPages = import.meta.env.MODE === 'pages'
export interface Service {
  base: string
  useLogin: boolean
}

// Keep Pages preferences separate from other projects on the same github.io host.
const key = 'agarisnap.service.v1:' + import.meta.env.BASE_URL

export function customService(input: string, useLogin: boolean): Service {
  const text = input.trim()
  const invalid = new Error('请填写 HTTPS 地址，不含账号、密码、参数或片段')
  if (!/^https:\/\/[^/]/i.test(text) || /[\s\\?#@]/.test(text)) throw invalid
  let url: URL
  try { url = new URL(text) } catch { throw invalid }
  if (url.username || url.password || url.protocol !== 'https:') throw invalid
  const path = url.pathname.replace(/\/+$/, '').replace(/\/api(?:\/(?:health|recognize))?$/, '')
  return { base: url.origin + path + '/api', useLogin }
}

function readService(): Service | undefined {
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? 'null')
    if (typeof saved?.base === 'string') return customService(saved.base, saved.useLogin === true)
  } catch { /* Missing storage or invalid settings must leave manual input available. */ }
}

export const service = shallowRef<Service | undefined>(
  isPages ? readService() : { base: '/api', useLogin: false },
)

export function serviceCredentials(target: Service): RequestCredentials {
  return target.useLogin ? 'include' : 'same-origin'
}

export function saveService(next?: Service) {
  if (!isPages) return
  if (next) localStorage.setItem(key, JSON.stringify(next))
  else localStorage.removeItem(key)
  service.value = next
}

if (isPages) {
  window.addEventListener('storage', event => {
    if (event.key === key || event.key === null) service.value = readService()
  })
}
