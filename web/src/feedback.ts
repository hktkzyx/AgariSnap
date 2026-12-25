import { ref } from 'vue'
import type { Feedback } from './corrections'

const key = 'agarisnap.feedback.v1'
const maxPending = 20
function preference() {
  try { return localStorage.getItem(key) ?? '' }
  catch { return '' }
}

// This random value stays in the browser. A fresh opt-in never revives older drafts.
export const feedbackConsent = ref(preference())
export const feedbackStatus = ref('')
export const pendingCount = ref(0)
export const sending = ref(false)
let upload: AbortController | undefined
let retry: number | undefined

// A separate database keeps images out of the table history, backups and migrations.
function outbox<T>(run: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return new Promise((resolve,reject) => {
    const open = indexedDB.open('agarisnap-feedback',1)
    open.onupgradeneeded = () => open.result.createObjectStore('pending')
    open.onerror = () => reject(open.error)
    open.onsuccess = () => {
      const db = open.result
      try {
        const tx = db.transaction('pending','readwrite')
        tx.onabort = () => reject(tx.error)
        const request = run(tx.objectStore('pending'))
        tx.oncomplete = () => resolve(request.result)
      } catch (error) { reject(error) }
      finally { db.close() }
    }
  })
}

function current(token: string) {
  return !!token && token === feedbackConsent.value && token === preference()
}

export async function enqueueFeedback(item?: Feedback) {
  if (!item || !current(item.consent)) return
  try {
    const count = await outbox(store => {
      const request = store.count()
      request.onsuccess = () => {
        if (request.result < maxPending && current(item.consent)) {
          store.put(item,item.sample.request_id)
        }
      }
      return request
    })
    if (!current(item.consent)) return
    if (count >= maxPending) {
      feedbackStatus.value = '待传已满，本手未保存'
      return
    }
    void flushFeedback()
  } catch {
    feedbackStatus.value = '无法暂存纠错样本，请检查浏览器空间'
  }
}

async function send(item: Feedback) {
  const body = new FormData()
  body.append('sample',JSON.stringify(item.sample))
  body.append('image',item.image,'tiles.jpg')
  upload = new AbortController()
  const timer = window.setTimeout(() => upload?.abort(),10000)
  try {
    const r = await fetch('/api/feedback',{
      method:'POST', body, headers:{ 'X-AgariSnap-Feedback':'1' },
      signal:upload.signal, redirect:'manual', cache:'no-store',
    })
    if ([413,415,422].includes(r.status)) return '样本格式无效，已跳过'
    if (!r.ok || !r.headers.get('Content-Type')?.includes('application/json')) throw new Error()
    const { status } = await r.json()
    if (status !== 'saved' && status !== 'duplicate') throw new Error()
    return '纠错样本已保存'
  } finally {
    clearTimeout(timer)
    upload = undefined
  }
}

let requested = false
export async function flushFeedback() {
  const token = feedbackConsent.value
  if (!current(token)) return
  if (sending.value) { requested = true; return }
  clearTimeout(retry)
  sending.value = true
  try {
    while (current(token)) {
      const ids = await outbox(store => store.getAllKeys())
      if (!current(token)) return
      pendingCount.value = ids.length
      if (!ids.length) return
      const item: Feedback | undefined = await outbox(store => store.get(ids[0]))
      if (!item || !current(token)) continue
      if (item.consent === token) {
        if (!navigator.onLine) { feedbackStatus.value = '等待联网'; return }
        const message = await send(item)
        if (!current(token)) return
        feedbackStatus.value = message
      }
      await outbox(store => store.delete(ids[0]))
    }
  } catch {
    if (!current(token)) return
    feedbackStatus.value = '样本待重试，请检查登录和网络'
    retry = window.setTimeout(flushFeedback,60000)
  } finally {
    sending.value = false
    if (requested) { requested = false; void flushFeedback() }
  }
}

function syncPreference() {
  const token = preference()
  if (token === feedbackConsent.value) return
  feedbackConsent.value = token
  feedbackStatus.value = ''
  clearTimeout(retry)
  upload?.abort()
  if (token) void flushFeedback()
  else {
    pendingCount.value = 0
    void outbox(store => store.clear()).catch(() => {
      feedbackStatus.value = '清理待传样本失败，请检查浏览器存储权限'
    })
  }
}

export function setFeedback(enabled: boolean) {
  try {
    if (enabled) localStorage.setItem(key,crypto.randomUUID())
    else localStorage.removeItem(key)
    syncPreference()
  } catch {
    feedbackStatus.value = '设置未保存，请检查浏览器存储权限'
  }
}

export function startFeedback() {
  window.addEventListener('storage', e => {
    if (e.key === key || e.key === null) syncPreference()
  })
  window.addEventListener('online',flushFeedback)
  void flushFeedback()
}
