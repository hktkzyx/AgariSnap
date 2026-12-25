import { computed, ref, shallowRef } from 'vue'
import { defaults, start, threshold, type Book, type Config } from './match'
import { dateOf, emptyLibrary, localTime, logFor, newGame, readLibrary, writeLibrary, type Changes, type Game, type Person } from './storage'

export const library = shallowRef(emptyLibrary())
export const busy = ref(false)
export const ready = ref(false)
export const loadError = ref('')
export const current = computed(()=>library.value.games.find(g=>g.book.id===library.value.currentId))
export const games = computed(()=>library.value.games.slice().sort((a,b)=>(b.startedAt??'').localeCompare(a.startedAt??'')))
// Number all tables for a day before filtering so a game keeps its place in different views.
export const numbers = computed(()=>{
  const result=new Map<string,number>()
  let previous='', count=0
  for (const game of games.value.slice().reverse()) {
    const day=dateOf(game)
    if (!day) continue
    if (day!==previous) count=0
    previous=day
    result.set(game.book.id,++count)
  }
  return result
})
export const appearances = computed(()=>{
  const counts=new Map<string,number>()
  for (const g of games.value) {
    if (!g.voided) for (const id of g.playerIds) if (id) counts.set(id,(counts.get(id)??0)+1)
  }
  return counts
})
export const people = computed(()=>{
  const recent = new Map<string,number>()
  for (const g of games.value) {
    for (const id of g.playerIds) if (id && !recent.has(id)) recent.set(id,recent.size)
  }
  return library.value.people.slice().sort((a,b)=> Number(b.enabled)-Number(a.enabled) ||
    (appearances.value.get(b.id)??0)-(appearances.value.get(a.id)??0) ||
    (recent.get(a.id)??Infinity)-(recent.get(b.id)??Infinity) || a.name.localeCompare(b.name))
})
export const personName = (p: Person) => p.name+(p.note?' · '+p.note:'')
export const signed = (v:number, precision=4) => {
  const number=Number(v.toFixed(precision))
  return number===0?'0':number.toLocaleString('en-US',{maximumFractionDigits:precision,signDisplay:'always'})
}
export async function load() {
  try { library.value=await readLibrary(); ready.value=true }
  catch (e) {
    loadError.value=e instanceof Error && e.message.includes('刷新') ? e.message :
      '无法读取或升级本机账本，请检查浏览器存储权限并刷新。原数据未改动。'
  }
}
export async function save(changes:Changes) {
  if (!ready.value || busy.value) throw new Error('正在读写账本，请稍候')
  busy.value=true
  try { library.value=await writeLibrary(library.value,changes) }
  finally { busy.value=false }
}
export function changeBook(g:Game, book:Book): Game {
  return { ...g, book, endedAt:logFor(book).state.finished?localTime():null }
}
export function status(g:Game) {
  return g.voided?'已作废':logFor(g.book).state.finished?'已结算':g===current.value?'进行中':'已暂停'
}
export function cloneConfig(g:Game):Config {
  const c = g.book.config
  const names = g.playerIds.map((id,i)=>people.value.find(p=>p.id===id)?.name ?? c.names[i])
  return { ...c, names:new Set(names).size===4 ? names : [...c.names], uma:[...c.uma],
    rules:{ ...defaults().rules,...c.rules }, endTarget:threshold(c) }
}
export function repeatGame(g:Game) {
  return newGame(start(cloneConfig(g)),[...g.playerIds],g.practice)
}

export const createId = ':new'
export function seatError(ids:string[]) {
  const selected = ids.filter(x=>x && x!==createId)
  return new Set(selected).size!==selected.length?'同一位牌友不能占两个座位':''
}
export function linkSeats(ids:string[], names:string[]) {
  const created:Person[]=[]
  const playerIds=ids.map((id,i)=>{
    if (id!==createId) return id||null
    const name=names[i]
    const same=people.value.filter(p=>p.name===name)
    let note=''
    for (let n=2;same.some(p=>p.note===note);n++) note='同名 '+n
    const p={id:crypto.randomUUID(),name,note,enabled:true}
    created.push(p)
    return p.id
  })
  return {playerIds, created}
}
