import { replay, type Book } from './match'

export interface Person { id: string; name: string; note: string; enabled: boolean }
export interface Game {
  book: Book
  playerIds: (string | null)[]
  startedAt: string | null
  endedAt: string | null
  practice: boolean
  voided: boolean
}
interface Index { currentId: string | null; revision: string | null }
export interface Library extends Index { games: Game[]; people: Person[] }
export interface Changes {
  games?: Game[]
  people?: Person[]
  currentId?: string | null
  removeGameId?: string
}

export const emptyLibrary = (): Library => ({ games:[], people:[], currentId:null, revision:null })
// Keep the calendar day on which the table opened, including on trips across time zones.
export function localTime(date = new Date()) {
  return new Date(date.getTime()-date.getTimezoneOffset()*60000).toISOString().slice(0,-1)
}
export const dateOf = (g: Game) => g.startedAt?.slice(0,10)
export const when = (g: Game) => g.startedAt?.slice(0,16).replace('T',' ') ?? '日期待补'
export function newGame(book: Book, playerIds: Game['playerIds'], practice = false): Game {
  return { book, playerIds, startedAt:localTime(), endedAt:null, practice, voided:false }
}
function legacy(book: Book): Game {
  return { ...newGame(book,[null,null,null,null]), startedAt:null }
}

// Saved books are immutable. Only a replaced book needs another replay.
const cache = new WeakMap<Book,ReturnType<typeof replay>>()
export function logFor(book: Book) {
  const previous = cache.get(book)
  if (previous) return previous
  const log = replay(book)
  cache.set(book,log)
  return log
}

function check(value: unknown): asserts value {
  if (!value) throw new Error('牌局、日期或牌友资料无效，请核对后重试')
}
function validTime(t: unknown) {
  if (t === null) return true
  return typeof t === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}$/.test(t) &&
    new Date(t+'Z').toISOString() === t+'Z'
}
function validate(data: Library) {
  check(Array.isArray(data.games) && Array.isArray(data.people))
  const people = new Set<string>(), games = new Set<string>()
  for (const p of data.people) {
    check(typeof p.id==='string' && /^[\w-]{1,80}$/.test(p.id) && !people.has(p.id) &&
      typeof p.name==='string' && p.name.trim()===p.name && p.name.length>0 && p.name.length<=16 &&
      typeof p.note==='string' && p.note.length<=48 && typeof p.enabled==='boolean')
    people.add(p.id)
  }
  for (const g of data.games) {
    const { state } = logFor(g.book)
    const ids = g.playerIds
    check(!games.has(g.book.id) && Array.isArray(ids) && ids.length===4 &&
      ids.every(id=>id===null || people.has(id)) &&
      new Set(ids.filter(Boolean)).size===ids.filter(Boolean).length &&
      typeof g.practice==='boolean' && typeof g.voided==='boolean' &&
      validTime(g.startedAt) && validTime(g.endedAt) && (state.finished || g.endedAt===null))
    games.add(g.book.id)
  }
  check(data.currentId===null || (games.has(data.currentId) &&
    !data.games.find(g=>g.book.id===data.currentId)!.voided))
}

function database() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    let blocked=false
    const req = indexedDB.open('agarisnap', 2)
    req.onupgradeneeded = e => {
      const db = req.result, tx = req.transaction!
      const meta = db.createObjectStore('meta')
      db.createObjectStore('people')
      if (e.oldVersion === 0) {
        db.createObjectStore('tables')
        return
      }
      // Read, verify, and re-key the original snapshot in the same upgrade transaction.
      const tables = tx.objectStore('tables')
      const old = tables.get('active')
      old.onsuccess = () => {
        try {
          if (old.result===undefined) return
          const game = legacy(old.result.book)
          logFor(game.book)
          tables.delete('active')
          tables.put(game,game.book.id)
          meta.put({ currentId:game.book.id, revision:crypto.randomUUID() },'index')
        } catch { tx.abort() }
      }
    }
    req.onblocked = () => {
      blocked=true
      reject(new Error('请先关闭其他一拍即和页面，再刷新以升级账本'))
    }
    req.onerror = () => reject(req.error)
    req.onsuccess = () => blocked ? req.result.close() : resolve(req.result)
  })
}

const stores = ['tables','people','meta']
export async function readLibrary(): Promise<Library> {
  const db = await database()
  try {
    const data = await new Promise<Library>((resolve,reject)=>{
      const tx = db.transaction(stores)
      const games = tx.objectStore('tables').getAll()
      const people = tx.objectStore('people').getAll()
      const index = tx.objectStore('meta').get('index')
      tx.oncomplete = () => resolve({ ...emptyLibrary(), ...index.result, games:games.result, people:people.result })
      tx.onabort = () => reject(tx.error)
    })
    validate(data)
    return data
  } finally { db.close() }
}

function upsert<T>(original:T[], changes:T[], key:(item:T)=>string) {
  const map = new Map(original.map(x=>[key(x),x]))
  for (const item of changes) map.set(key(item),item)
  return [...map.values()]
}

export async function writeLibrary(previous: Library, changes: Changes) {
  // Detach Vue proxies before opening the transaction. Write only records that changed.
  const { games=[], people=[], currentId=previous.currentId, removeGameId }: Changes = JSON.parse(JSON.stringify(changes))
  if (removeGameId!==undefined) {
    check(previous.games.some(g=>g.book.id===removeGameId) && !games.some(g=>g.book.id===removeGameId))
  }
  const next: Library = {
    currentId:currentId===removeGameId?null:currentId, revision:crypto.randomUUID(),
    games:upsert(previous.games.filter(g=>g.book.id!==removeGameId),games,g=>g.book.id),
    people:upsert(previous.people,people,p=>p.id),
  }
  validate(next)
  const db = await database()
  try {
    return await new Promise<Library>((resolve,reject)=>{
      const tx = db.transaction(stores,'readwrite')
      const meta = tx.objectStore('meta')
      const index = meta.get('index')
      index.onsuccess = () => {
        // A single revision protects the pointer, player links and every book together.
        if ((index.result?.revision ?? null)!==previous.revision ||
            (index.result?.currentId ?? null)!==previous.currentId) {
          reject(new Error('其他页面已更新牌局或牌友，请刷新后再试'))
          tx.abort()
          return
        }
        const tables = tx.objectStore('tables')
        if (removeGameId!==undefined) tables.delete(removeGameId)
        for (const g of games) tables.put(g,g.book.id)
        for (const p of people) tx.objectStore('people').put(p,p.id)
        meta.put({ currentId:next.currentId, revision:next.revision },'index')
      }
      tx.oncomplete = () => resolve(next)
      tx.onabort = () => reject(new Error('保存失败，请检查本机存储空间。原记录未改动。'))
    })
  } finally { db.close() }
}

export function backup({ currentId, games, people }: Library) {
  return { version:2, kind:'agarisnap-library', currentId, games, people }
}
export function exportFile(data: Book | Library) {
  const single = 'entries' in data
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob([JSON.stringify(single ? data : backup(data))], { type:'application/json' }))
  link.download = 'agarisnap-' + (single ? data.id+'-'+data.entries.length : 'all-'+localTime().slice(0,10)) + '.json'
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 1000)
}

function same(a: unknown,b: unknown) {
  const encode = (obj: unknown) => JSON.stringify(obj,(_,v) => v && typeof v==='object' && !Array.isArray(v)
    ? Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])) : v)
  return encode(a)===encode(b)
}
export function planImport(local:Library, raw:unknown) {
  const single = (raw as Book)?.version===1
  let data:Library
  if (single) {
    const book = raw as Book
    const old = local.games.find(g=>g.book.id===book.id)
    const game = old && same(book.config,old.book.config)
      ? { ...old, book, endedAt:logFor(book).state.finished ? old.endedAt : null }
      : legacy(book)
    data = { ...emptyLibrary(), games:[game], currentId:game.voided?null:book.id,
      people:local.people.filter(p=>game.playerIds.includes(p.id)) }
  } else {
    const full = raw as ReturnType<typeof backup>
    check(full?.kind==='agarisnap-library' && full.version===2)
    data = { ...full, revision:null }
  }
  validate(data)
  const added:Game[] = [], changed:Game[] = [], people:Person[] = [], edited:Person[] = []
  let skipped = 0
  const localGames = new Map(local.games.map(g=>[g.book.id,g]))
  const localPlayers = new Map(local.people.map(p=>[p.id,p]))
  for (const g of data.games) {
    const old = localGames.get(g.book.id)
    if (!old) added.push(g)
    else if (same(old,g)) skipped++
    else changed.push(g)
  }
  if (!single) for (const p of data.people) {
    const old = localPlayers.get(p.id)
    if (!old) people.push(p)
    else if (same(old,p)) skipped++
    else edited.push(p)
  }
  const conflicts = changed.length+edited.length
  function merge(replace:boolean): Changes {
    let currentId = local.games.length ? local.currentId : data.currentId
    if (replace && changed.some(g=>g.book.id===currentId && g.voided)) currentId=null
    return { currentId, games:replace?[...added,...changed]:added, people:replace?[...people,...edited]:people }
  }
  return { added:added.length, people:people.length, skipped, conflicts, changed, edited, merge }
}
export async function readFile(file: File, local:Library) {
  if (file.size > 128 * 1024 * 1024) throw new Error('备份超过 128 MiB')
  try { return planImport(local,JSON.parse(await file.text())) }
  catch { throw new Error('备份格式、版本或牌局记录无效，原牌局已保留') }
}
