import { describe, it, expect } from 'vitest'
import { append, defaults, handFor, presetName, presets, ranking, replay, roundLabel, settlement, start, type Action, type Book } from './match'
import { sample } from './scoring'
import { parseTiles } from './tiles'

const table = () => start(defaults())
const state = (b: Book) => replay(b).state
const act = (b: Book, a: Action) => append(b, { ...a, id: String(b.entries.length + 1) })
const drawn = (b: Book, ...tenpai: number[]) => act(b, { type: 'draw', tenpai })
const ready = (b: Book, who: number) => act(b, { type: 'riichi', who, level: 1 })
describe('四家账本', () => {
  it('G01 一家听牌，连庄、轮庄、本场数', () => {
    const b = drawn(table(), 0)
    expect(state(b)).toMatchObject({ points: [28000,24000,24000,24000], honba: 1, round: 0 })
    expect(state(drawn(b, 1))).toMatchObject({ honba: 2, round: 1, dealer: 1 })
    expect(state(drawn(b, 1,2))).toMatchObject({ points: [26500,25500,25500,22500] })
    expect(state(drawn(b, 1,2,3)).points).toEqual([25000,25000,25000,25000])
    expect(state(drawn(b, 0,1,2,3)).points).toEqual(state(b).points)
  })
  it('逐局明细按局开始时的本场数标记，手动结算不带下一局局名', () => {
    const b = act(table(), { type: 'abort' })
    const win = act(b, { type: 'win', hands: [{ ...sample(), honba: 1 }] })
    const end = act(win, { type: 'end' })
    expect(replay(end).lines.map(line => line.label)).toEqual([
      '东一局 · 0 本场 · 途中流局 · 连庄',
      '东一局 · 1 本场 · 玩家二 荣和 · 玩家三放铳',
      '终局结算',
    ])
    expect(state(act(end, { type: 'undo' }))).toEqual(state(win))
  })
  it('G02 返点、头名奖励、顺位马、同分、取整', () => {
    const c = defaults()
    expect(ranking([40000,30000,20000,10000], c).map(x => x.pt)).toEqual([50,10,-20,-40])
    c.first = 2
    expect(ranking([25000,25000,25000,25000], c).map(x => x.who)).toEqual([2,3,0,1])
    c.ties = 'share'
    c.rounding = 'integer'
    expect(ranking([35000,35000,15500,14500], c).map(x => x.pt)).toEqual([30,30,-25,-36])
  })
  it('立直、流局、撤销和重试，序列化恢复后供托不重复', () => {
    const b = ready(table(), 1)
    expect(append(b,b.entries[0])).toBe(b)
    expect(() => ready(b, 1)).toThrow()
    expect(() => drawn(b, 2)).toThrow()
    const draw = drawn(b, 1)
    expect(state(draw)).toMatchObject({ sticks: 1, riichi: [0,0,0,0], points: [24000,27000,24000,24000] })
    expect(state(act(draw,{ type: 'undo' }))).toEqual(state(b))
    const win = act(draw,{ type: 'win', hands: [{...sample(), sticks: 1, honba: 1}] })
    expect(state(JSON.parse(JSON.stringify(win)))).toMatchObject({ sticks: 0, points: [24000,27000,27300,21700] })
    expect(() => replay({ ...b, entries: [...b.entries,...b.entries] })).toThrow()
    expect(() => replay({ ...win, config: { ...win.config, start: -1 } })).toThrow()
  })
  it('一炮双响，按放铳下家优先结算供托和本场，校验同时出现的实体牌', () => {
    const b = drawn(ready(table(), 3), 0,1,2,3)
    const a = { ...sample(), sticks: 1, honba: 1 }
    const other = { ...a, winner: 3, tiles: parseTiles('234m678p23455678s') }
    const r = act(b,{ type: 'win', hands: [a,other] })
    expect(state(r).points).toEqual([25000,27000,20700,27300])
    expect(() => act(b,{ type: 'win', hands: [a,{ ...other, loser: 0 }] })).toThrow()
    expect(() => act(b,{ type: 'win', hands: [a,a] })).toThrow()
  })
  it('一炮双响依桌规自动识别无役，供托、本场与回放保持一致', () => {
    const config = defaults()
    config.rules.allowNoYaku = true
    const b = drawn(ready(start(config), 3), 0,1,2,3)
    config.rules.allowNoYaku = false
    const a = { ...sample(), sticks: 1, honba: 1 }
    const other = { ...a, winner: 3, tiles: parseTiles('123m45688p345678s'), win: 1 }
    expect(() => act({...b,config},{type:'win',hands:[a,other]})).toThrow('不允许无役')
    for (const hands of [[a, other], [other, a]]) {
      const win = act(b, { type: 'win', hands })
      expect(state(JSON.parse(JSON.stringify(win)))).toMatchObject({
        points: [25000,27000,22200,25800], sticks: 0, honba: 0, dealer: 1,
      })
      expect(state(act(win, { type: 'undo' }))).toEqual(state(b))
    }
    expect(() => act(b, { type: 'win', hands: [{ ...a, special: 'last' }, other] })).toThrow('特殊和牌条件')
  })
  it('旧账本按当手的无役标记回放，不改变后续规则或绕过新桌规', () => {
    const old = JSON.parse(JSON.stringify(table()))
    delete old.config.rules.allowNoYaku
    expect(state(old)).toEqual(state(table()))
    const h = { ...sample(), winner:3, tiles:parseTiles('123m45688p345678s'), win:1 }
    old.entries.push({ type:'win', id:'old', hands:[{...h,special:'noYaku'},sample()] })
    expect(state(old).points).toEqual([25000,27000,22500,25500])
    expect(() => act(old,{type:'win',hands:[h]})).toThrow('不允许无役')
    expect(state(act(old,{type:'undo'}))).toEqual(state(table()))
    old.config.rules.allowNoYaku = false
    expect(() => replay(old)).toThrow('特殊和牌条件')
    old.config.rules.allowNoYaku = 'false'
    expect(() => replay(old)).toThrow('缺少牌桌规则')
  })
  it('完整半庄、终局、撤销与提前结算未领供托', () => {
    const config = defaults()
    config.extension = false
    let b = start(config)
    for (let i=0;i<8;i++) {
      expect(handFor(state(b), i % 4).winner).toBe(0)
      b = drawn(b)
    }
    expect(state(b).finished).toBe(true)
    expect(state(act(b,{ type: 'undo' }))).toMatchObject({ finished: false, round: 7 })
    expect(state(act(ready(table(),2),{ type: 'end' }))).toMatchObject({ points: [26000,25000,24000,25000], sticks: 0 })
  })
  it('全庄按东南西北推进，北四局连庄结束后终局', () => {
    let b = start({...defaults(), rounds:4, first:1})
    for (let i=0;i<15;i++) {
      expect(handFor(state(b),1).wind).toBe(Math.floor(i / 4))
      b = drawn(b)
    }
    expect(roundLabel(state(b))).toBe('北四局')
    b = drawn(b,0,1,2,3)
    expect(state(b)).toMatchObject({round:15, dealer:0, honba:16, finished:false})
    expect(state(drawn(b))).toMatchObject({round:15, finished:true})
    expect(() => start({...defaults(),rounds:3})).toThrow('场数')
  })
  it('无限循环跨北四保留供托与本场，按东场计分，允许负分、手动终局、导入与撤销', () => {
    let b = start({...defaults(), rounds:0, first:2, start:1000, drawPool:0, endTarget:1000})
    for (let i=0;i<15;i++) b = drawn(b)
    b = drawn(ready(b,0),0)
    const s = state(b)
    expect(s).toMatchObject({round:16, dealer:2, honba:16, sticks:1, finished:false})
    expect(roundLabel(s)).toBe('第 2 圈 · 东一局')
    expect(handFor(s,3)).toMatchObject({wind:0, winner:1})
    const h = {...sample(),honba:16,sticks:1}
    expect(() => act(b,{type:'win',hands:[{...h,wind:3}]})).toThrow('局况')
    b = act(b,{type:'win',hands:[h]})
    expect(state(b)).toMatchObject({points:[-6800,1000,1000,8800], round:17, honba:0, sticks:0, finished:false})
    const end = act(b,{type:'end'})
    expect(state(JSON.parse(JSON.stringify(end))).finished).toBe(true)
    expect(state(act(end,{type:'undo'}))).toEqual(state(b))
  })
  it('无限局超过 99 本场与 5000 笔仍可和牌结算', () => {
    const b = start({...defaults(),rounds:0})
    b.entries = Array.from({length:5001},(_,i) => ({type:'draw',tenpai:[],id:String(i)}))
    const s = state(b)
    expect(s.honba).toBe(5001)
    expect(state(act(b,{type:'win',hands:[{...sample(),honba:s.honba,wind:handFor(s,2).wind}]})))
      .toMatchObject({round:5002, honba:0, finished:false})
  })
  it('四种计分预设套用后可独立修改，按头名奖、顺位马、同分和小数结算', () => {
    const all = presets.map(p => ({ ...defaults(), ...settlement(p) }))
    expect(all.map(presetName)).toEqual(['天凤','雀魂','M 联赛','WRC'])
    expect(all.map(c=>ranking([40100,30000,20000,9900],c).map(r=>r.pt))).toEqual([
      [50.1,10,-20,-40.1], [30.1,10,-10,-30.1], [60.1,10,-20,-50.1], [25.1,5,-15,-35.1],
    ])
    expect(ranking([35000,35000,20000,10000],all[2]).map(r=>r.pt)).toEqual([35,35,-20,-50])
    all[1].uma[0] = 25
    expect(presetName(all[1])).toBe('自定义')
    expect(settlement(presets[1]).uma[0]).toBe(15)
  })
  it('雀魂 25000 返点与 30000 终局线独立，旧账本仍按原返点判断加赛', () => {
    const c = {...defaults(), ...settlement(presets[1]), rounds:1}
    const b = drawn(drawn(drawn(drawn(start(c)))))
    expect(state(b)).toMatchObject({round:4,finished:false})
    expect(state(JSON.parse(JSON.stringify(b)))).toEqual(state(b))
    delete b.config.endTarget
    expect(state(b)).toMatchObject({round:3,finished:true})
    expect(() => start({...c,endTarget:0})).toThrow('终局线')
  })
  it('关闭包牌后省略来源的账本可回放，开启时拒绝', () => {
    const c = defaults()
    c.rules.pao = false
    const b = act(start(c),{type:'win', hands:[{ ...sample(),tiles:parseTiles('234m45688p345s'),
      melds:[{kind:'pon',tiles:parseTiles('777z'),from:null}] }]})
    expect(state(JSON.parse(JSON.stringify(b)))).toEqual(state(b))
    b.config.rules.pao = true
    expect(() => replay(b)).toThrow('包牌')
  })
})
