import { defaultRules } from './scoring'
import { player, ranking, threshold, type Config, type RecordLine } from './match'
import { dateOf, localTime, logFor, type Game, type Person } from './storage'

export function ruleKey(c:Config) {
  // Ignore names and starting seat. Preset labels alone omit custom table rules.
  const rules = Object.keys(defaultRules()) as (keyof Config['rules'])[]
  return JSON.stringify([c.rounds,c.start,c.target,c.oka,c.uma,c.ties,c.rounding,c.drawPool,c.repeat,
    c.maxWinners,c.honbaOnce,!!c.rounds && c.bust,!!c.rounds && c.agariYame,
    (c.rounds===1||c.rounds===2) && c.extension, c.rounds?threshold(c):null,
    ...rules.map(key=>c.rules[key]??false)])
}
export function eligible(g:Game, includeEarly:boolean) {
  const {lines,state}=logFor(g.book)
  return !g.practice && !g.voided && state.finished &&
    (includeEarly || !g.book.config.rounds || lines.at(-1)?.entry.type!=='end') &&
    lines.some(l=>l.entry.type==='win'||l.entry.type==='draw')
}
export function inRange(g:Game, from:string, to:string) {
  const day=dateOf(g)
  return !from && !to || !!day && (!from || day>=from) && (!to || day<=to)
}
export function daysAgo(days:number) {
  const date=new Date()
  date.setDate(date.getDate()-days)
  return localTime(date).slice(0,10)
}

interface Played {
  game:Game
  line:RecordLine
  win?:RecordLine['wins'][number]
  riichi:boolean
  dealt:boolean
  loss:number
  draw:boolean
  tenpai:boolean
}
export interface Standing {
  id:string
  name:string
  guest:boolean
  pt:number
  mean:number
  averageRank:number
  results:{game:Game;rank:number;pt:number;seat:number}[]
}
export function standings(games:Game[], people:Person[]) {
  const names = new Map(people.map(p=>[p.id,p.name+(p.note?' · '+p.note:'')]))
  const records=new Map<string,Standing>()
  for (const game of games) {
    const {book,playerIds}=game
    for (const {who,rank,pt} of ranking(logFor(book).state.points,book.config)) {
      const id=playerIds[who]??(book.id+':'+who)
      const record:Standing=records.get(id)??{
        id,name:names.get(id)??book.config.names[who],guest:!playerIds[who],pt:0,mean:0,averageRank:0,results:[],
      }
      record.results.push({game,rank,pt,seat:who})
      record.pt+=pt
      record.averageRank+=rank
      records.set(id,record)
    }
  }
  for (const row of records.values()) {
    row.averageRank/=row.results.length
    row.mean=row.pt/row.results.length
  }
  return [...records.values()]
}

export function performance(row:Standing) {
  const hands:Played[]=[]
  for (const {game,seat} of row.results) {
    for (const line of logFor(game.book).lines) {
      const {entry,before,wins}=line
      if (entry.type!=='win' && entry.type!=='draw') continue
      // Hand winds are relative to the dealer before the hand. Riichi and tenpai use fixed seats.
      const h=wins[0]?.hand
      const dealt=h?.method==='ron' && player(h.loser!,before.dealer)===seat
      hands.push({game,line,win:wins.find(w=>w.who===seat),riichi:!!before.riichi[seat],dealt,
        loss:dealt ? -line.delta[seat] : 0,draw:entry.type==='draw',
        tenpai:entry.type==='draw' && entry.tenpai.includes(seat)})
    }
  }
  const wins=hands.filter(h=>h.win), losses=hands.filter(h=>h.dealt)
  const riichi=hands.filter(h=>h.riichi), draws=hands.filter(h=>h.draw)
  const rate=(name:string, matches:Played[], total=hands)=>({
    name, matches, total:total.length, value:total.length?matches.length/total.length*100:null,
  })
  const yaku=new Map<string,Played[]>()
  for (const h of wins) {
    const list=h.win!.result.yaku
    for (const name of new Set(list.length?list.map(y=>y.name):['无役'])) {
      if (!yaku.has(name)) yaku.set(name,[])
      yaku.get(name)!.push(h)
    }
  }
  return {
    hands,wins,losses,
    averageWin:wins.length?wins.reduce((n,h)=>n+h.win!.result.points,0)/wins.length:null,
    averageLoss:losses.length?losses.reduce((n,h)=>n+h.loss,0)/losses.length:null,
    yaku:[...yaku].map(([name,list])=>rate(name,list,wins)).sort((a,b)=>b.matches.length-a.matches.length),
    rates:[
      rate('和牌率',wins), rate('放铳率',losses), rate('立直率',riichi),
      rate('立直后和牌率',riichi.filter(h=>h.win),riichi),
      rate('自摸占比',wins.filter(h=>h.win!.hand.method==='tsumo'),wins),
      rate('荒牌听牌率',draws.filter(h=>h.tenpai),draws),
    ],
  }
}
