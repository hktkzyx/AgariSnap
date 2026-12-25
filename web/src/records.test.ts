import { describe, expect, it } from 'vitest'
import { append, defaults, start, type Action, type Book } from './match'
import { sample } from './scoring'
import { parseTiles } from './tiles'
import { backup, emptyLibrary, logFor, newGame, planImport, type Game } from './storage'
import { eligible, inRange, performance, ruleKey, standings } from './stats'

const people = ['阿岚','小满','大川','小林','老周'].map((name,i)=>({id:'p'+i,name,note:'',enabled:true}))
const ids = people.slice(0,4).map(p=>p.id)
const act=(book: Book, ...actions:Action[])=>actions.reduce((b,a)=>append(b,{...a,id:String(b.entries.length)}),book)
function game(...actions:Action[]) {
  const book=act(start({...defaults(),rounds:0}),...actions)
  const g=newGame(book,ids)
  return {...g, startedAt:'2026-12-25T20:00:00.000'}
}
const stats=(g:Game,id:string)=>performance(standings([g],people).find(row=>row.id===id)!)
const draw:Action={type:'draw',tenpai:[]}
const end:Action={type:'end'}
const win:Action={type:'win',hands:[sample()]}

describe('多场战绩',()=>{
  it('按开桌日、局制与实际桌规筛选，不混用不同规则的 PT',()=>{
    const g=game(win,end)
    expect(inRange(g,'2026-12-25','2026-12-25')).toBe(true)
    expect(inRange({...g,startedAt:null},'2026-12-25','')).toBe(false)
    expect(inRange({...g,startedAt:null},'','')).toBe(true)
    const c=defaults()
    expect(ruleKey({...c,names:['a','b','c','d'],first:3})).toBe(ruleKey(c))
    for (const change of [{rounds:1},{uma:[30,10,-10,-30]},{rules:{...c.rules,pao:false}}]) {
      expect(ruleKey({...c,...change})).not.toBe(ruleKey(c))
    }
    expect(eligible(g,false)).toBe(true)
    for (const item of [game(end),game(draw),{...g,practice:true},{...g,voided:true}]) {
      expect(eligible(item,true)).toBe(false)
    }
    const early=newGame(act(start(defaults()),win,end),ids)
    expect(eligible(early,false)).toBe(false)
    expect(eligible(early,true)).toBe(true)
    expect(eligible({...g,book:act(g.book,{type:'undo'})},true)).toBe(false)
  })
  it('轮庄后双响只有一局一次放铳，按实际座位记录和牌和打点，撤销后重算',()=>{
    const h={...sample(),honba:1}
    const other={...h,winner:3,tiles:parseTiles('234m678p23455678s')}
    const g=game(draw,{type:'win',hands:[h,other]},end)
    const loser=stats(g,'p3')
    expect(loser.losses).toHaveLength(1)
    expect(loser.averageLoss).toBe(4300)
    expect(loser.rates[1].value).toBe(50)
    expect(stats(g,'p2').averageWin).toBe(2000)
    expect(stats(g,'p0').wins).toHaveLength(1)
    expect(stats(g,'p1').wins).toHaveLength(0)
    const corrected={...g,book:act(g.book,{type:'undo'},{type:'undo'},draw,end)}
    expect(stats(corrected,'p3').losses).toHaveLength(0)
    expect(stats(corrected,'p0').wins).toHaveLength(0)
    expect(logFor(corrected.book).lines).toHaveLength(3)
  })
  it('排除途中流局和未完局的立直，不把自摸支付或罚符当作放铳',()=>{
    const riichi:Action={type:'riichi',who:1,level:2}
    const g=game(riichi,{type:'abort'},riichi,{type:'draw',tenpai:[1]},
      {type:'win',hands:[{...sample(),method:'tsumo',loser:null,honba:2,sticks:2}]},riichi,end)
    const row=stats(g,'p1')
    expect(row.hands).toHaveLength(2)
    expect(row.rates.map(r=>r.value)).toEqual([0,0,50,0,null,100])
    expect(stats(g,'p2').rates.map(r=>r.value)).toEqual([50,0,0,null,100,0])
    expect(stats(g,'p2').averageWin).toBe(2700)
    expect(stats(g,'p2').yaku.map(y=>y.name)).toContain('门清自摸')
  })
  it('换人、换座、改名按牌友编号汇总，临时座位不跨场合并',()=>{
    const first=game(win,end)
    const second={...game(win,draw,draw,end),playerIds:['p1','p4','p2',null]}
    const list=standings([first,second],people.map(p=>({...p,name:'同名'})))
    expect(list).toHaveLength(6)
    const p=list.find(row=>row.id==='p1')!
    expect(p.results.map(r=>r.seat)).toEqual([1,0])
    expect(p.results).toHaveLength(2)
    expect(performance(p).rates[0].value).toBe(25)
    expect(p.mean).toBe(p.pt/2)
    expect(list.find(row=>row.id==='p4')!.results).toHaveLength(1)
    expect(first.book.config.names[1]).toBe('玩家二')
  })
})
describe('备份预览',()=>{
  const a=game(win,end), b=game(draw)
  const local={...emptyLibrary(),people,games:[a],currentId:a.book.id}
  it('全库导入保留当前场并去重，冲突只在明确选择后才替换',()=>{
    const version={...a,practice:true}
    const data=backup({...local,games:[version,b],currentId:b.book.id})
    const plan=planImport(local,data)
    expect(plan).toMatchObject({added:1,skipped:5,conflicts:1})
    expect(plan.merge(false)).toMatchObject({games:[b],currentId:a.book.id})
    expect(plan.merge(true).games).toEqual([b,version])
    expect(planImport(local,backup(local))).toMatchObject({added:0,skipped:6})
    expect(planImport(emptyLibrary(),data).merge(false)).toMatchObject({games:data.games,people,currentId:b.book.id})
  })
  it('旧版单场追加，保留旧名，不猜测日期和人员',()=>{
    const plan=planImport(local,b.book)
    expect(plan.merge(false).games![0]).toMatchObject({startedAt:null,playerIds:[null,null,null,null]})
    expect(plan.merge(false).currentId).toBe(a.book.id)
    expect(planImport(local,a.book).skipped).toBe(1)
    const update={...a.book,entries:a.book.entries.slice(0,1)}
    expect(planImport(local,update).merge(true).games![0].playerIds).toEqual(ids)
  })
  it('拒绝无效牌局、悬空关联、重复编号、非法日期和损坏数据',()=>{
    for (const bad of [{currentId:'gone'}, {people:[]}, {games:[a,a]},
      {games:[{...a,playerIds:['p0','p0',null,null]}]}, {games:[{...a,startedAt:'2026-02-31T12:00:00.000'}]},
      {games:[a,{...b,book:{...b.book,entries:[{type:'oops'}]}}]}]) {
      expect(()=>planImport(local,{...backup(local),...bad})).toThrow()
    }
    expect(local.games).toEqual([a])
  })
})
