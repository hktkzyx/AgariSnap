import { replay, type Book, type State } from './match'

interface Snapshot { revision: string; book: Book; state: State }

function database() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open('agarisnap', 1)
    req.onupgradeneeded = () => req.result.createObjectStore('tables')
    req.onerror = () => reject(req.error)
    req.onsuccess = () => resolve(req.result)
  })
}

export async function readTable(): Promise<Snapshot | undefined> {
  const db = await database()
  try {
    const saved = await new Promise<Snapshot | undefined>((resolve, reject) => {
      const req = db.transaction('tables').objectStore('tables').get('active')
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => reject(req.error)
    })
    if (saved) saved.state = replay(saved.book).state
    return saved
  } finally {
    db.close()
  }
}

export async function writeTable(book: Book, revision?: string): Promise<Snapshot> {
  // Detach Vue proxies and validate every event before opening the transaction.
  const copy: Book = JSON.parse(JSON.stringify(book))
  const next = { revision: crypto.randomUUID(), book: copy, state: replay(copy).state }
  const db = await database()
  try {
    return await new Promise<Snapshot>((resolve, reject) => {
      const tx = db.transaction('tables', 'readwrite')
      const store = tx.objectStore('tables')
      const current = store.get('active')
      current.onsuccess = () => {
        if (current.result?.revision !== revision) {
          reject(new Error('其他页面已更新牌局，请刷新后再试'))
          tx.abort()
        } else {
          store.put(next, 'active')
        }
      }
      tx.oncomplete = () => resolve(next)
      tx.onabort = () => reject(tx.error ?? new Error('保存失败，请检查存储空间'))
    })
  } finally {
    db.close()
  }
}

export function exportFile(book: Book) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob([JSON.stringify(book)], { type: 'application/json' }))
  link.download = 'agarisnap-' + book.id + '-' + book.entries.length + '.json'
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 1000)
}

export async function readFile(file: File): Promise<Book> {
  if (file.size > 8 * 1024 * 1024) throw new Error('备份超过 8 MiB')
  try {
    const book = JSON.parse(await file.text())
    replay(book)
    return book
  } catch {
    throw new Error('备份格式、版本或牌局记录无效，原牌局已保留')
  }
}
