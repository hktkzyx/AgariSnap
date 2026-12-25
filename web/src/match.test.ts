import { describe, it, expect } from 'vitest'
import { append, defaults, handFor, ranking, replay, start, type Action, type Book } from './match'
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
})
