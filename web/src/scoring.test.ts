import { describe, expect, it } from 'vitest'
import { defaultRules, encodeMeld, sample, score, type Hand } from './scoring'
import { dora, isFive, parseTiles as read, palette } from './tiles'

const allow = { ...defaultRules(), allowNoYaku:true }
const play = (input: Partial<Hand> = {}, rules = defaultRules()) => score({ ...sample(), ...input }, rules).result
const fail = (input: Partial<Hand>) => score({ ...sample(), ...input }).issue
describe('四人单手算分', () => {
  it('S01、S02、F001-D 更换和牌张不改变手牌', () => {
    const h = sample()
    expect(score(h).result).toMatchObject({ han: 2, fu: 30, points: 2000, payments: [0, 2000, -2000, 0] })
    h.win = 1
    expect(score(h).result).toMatchObject({ han: 1, fu: 40, points: 1300 })
    expect(h.tiles).toEqual(sample().tiles)
  })
  it('S03 本场与供托只算一次，按起庄位置轮转', () => {
    const h = { ...sample(), honba: 1, sticks: 1 }
    expect(score(h).result?.payments).toEqual([0, 3300, -2300, 0])
    expect(score(h, defaultRules(), 2).result?.payments).toEqual([-2300, 0, 0, 3300])
  })
  it('S04 赤五，S05 即使错牌合法也不修正', () => {
    expect(play({ win: 1, tiles: read('234m40688p345678s') })).toMatchObject({ points: 2600, fu: 40, han: 2 })
    for (const [tiles, points] of [['23434556779998p', 16000], ['23434556879998p', 12000]] as const) {
      expect(play({ win: 13, tiles: read(tiles), indicators: ['6p'] })?.points).toBe(points)
    }
  })
  it('S06 无役与不成和分开处理，S07 自摸，S08 亲家', () => {
    expect(fail({ tiles: read('123m45688p345678s'), win: 1 })?.message).toContain('无役')
    expect(fail({ tiles: read('124m45688p345678s') })?.message).toContain('未和')
    expect(play({ method: 'tsumo', loser: null })).toMatchObject({ han: 3, fu: 20, payments: [-1300, 2700, -700, -700] })
    expect(play({ winner: 0 })?.payments).toEqual([2900, 0, -2900, 0])
  })
  it('S09 无役荣和固定 0 番 30 符，不计宝牌、赤宝牌', () => {
    const h = { ...sample(), tiles: read('123m40688p345678s'), win: 1, indicators: read('4p') }
    expect(play(h,allow)).toEqual({ han: 0, fu: 30, yaku: [], points: 500, payments: [0,500,-500,0] })
    expect(play({ ...h, winner: 0 },allow)).toMatchObject({ points: 800, payments: [800,0,-800,0] })
    expect(score({ ...h, honba: 1, sticks: 1 }, allow, 2).result)
      .toMatchObject({ points: 500, payments: [-800,0,0,1800] })
    expect(fail(h)?.field).toBe('rules')
    expect(score({ ...h, tiles: read('124m40688p345678s') },allow).issue?.message).toContain('未和')
  })
  it('S10 无役自摸按庄闲分摊，本场和供托另计', () => {
    const h: Hand = { ...sample(), tiles: read('45688p345678s'), method: 'tsumo', loser: null,
      melds: [{ kind: 'chi', tiles: read('123m'), from: 3 }] }
    expect(fail(h)?.field).toBe('rules')
    expect(play(h,allow)).toMatchObject({ han: 0, fu: 30, points: 700, payments: [-300,700,-200,-200] })
    expect(play({ ...h, winner: 0 },allow)).toMatchObject({ points: 900, payments: [900,-300,-300,-300] })
    expect(play({ ...h, honba: 2, sticks: 1 },allow)).toMatchObject({ points: 700, payments: [-500,2300,-400,-400] })
  })
  it('允许无役时有役仍按实际番符和宝牌计分，门清自摸也算役', () => {
    const h = { tiles: read('123m40688p345678s'), win: 1, indicators: read('4p'), method: 'tsumo', loser: null } as const
    expect(play(h,allow)).toEqual(play(h))
    expect(play(h)?.han).toBe(3)
    expect(play({},allow)).toEqual(play())
    expect(play({ ...h, method:'ron', loser:2, special:'last' },allow)?.han).toBe(3)
  })
  it('七对子、十三面国士和亲家自摸', () => {
    expect(play({ tiles: read('1122m3344p5566s77z') })?.fu).toBe(25)
    expect(play({ tiles: read('119m19p19s1234567z') })?.yakuman).toBe(2)
    expect(play({ winner: 0, method: 'tsumo', loser: null })?.payments).toEqual([3900, -1300, -1300, -1300])
  })
  it('暗杠仍门清，明杠和加杠不能立直，里宝牌单独计', () => {
    for (const kind of ['closedKan', 'openKan', 'addedKan'] as const) {
      const h = { tiles: read('234m45688p345s'), indicators: read('11z'), melds: [
        { kind, tiles: read('7777z'), from: kind === 'closedKan' ? null : 1 },
      ] }
      expect(play(h)?.fu).toBe(kind === 'closedKan' ? 70 : 40)
      expect(!!play({ ...h, riichi: 1, ura: read('66z') })).toBe(kind === 'closedKan')
      expect(fail({ ...h, indicators: ['1z'] })?.field).toBe('indicators')
    }
    expect(play({ riichi: 1, ura: ['7p'] })?.han).toBe(5)
    expect(encodeMeld({ kind: 'chi', tiles: read('064m'), from: 3 })).toBe('m40-6')
    expect(encodeMeld({ kind: 'chi', tiles: read('123z'), from: 3 })).toBeUndefined()
    expect(encodeMeld({ kind: 'chi', tiles: read('505p'), from: 3 })).toBeUndefined()
    expect(encodeMeld({ kind: 'pon', tiles: read('456p'), from: 3 })).toBeUndefined()
  })
  it('四张白板可以开杠，不受赤五数量限制', () => {
    expect(isFive('5z')).toBe(false)
    expect(play({
      tiles: read('234m45688p345s'), indicators: read('11z'),
      melds: [{ kind: 'closedKan', tiles: read('5555z'), from: null }],
    })?.fu).toBe(70)
  })
  it('仅关闭包牌时允许省略碰、明杠与加杠的来源，保留原始空值', () => {
    const rules = { ...defaultRules(), pao:false }
    for (const kind of ['pon','openKan','addedKan'] as const) {
      const m = { kind, tiles:read(kind === 'pon' ? '777z' : '7777z'), from:null }
      const h = { ...sample(), tiles:read('234m45688p345s'), indicators:read('11z'), melds:[m] }
      expect(score(h).issue?.message).toContain('包牌')
      expect(score(h,rules).result?.han).toBe(1)
      expect(score(h,rules).result).toEqual(score({...h, melds:[{...m,from:1}]},rules).result)
      expect(h.melds[0].from).toBeNull()
      for (const from of [0, -1, 4, 1.5]) expect(encodeMeld({...m,from}, false)).toBeUndefined()
    }
    expect(encodeMeld({kind:'chi',tiles:read('123p'),from:null}, false)).toBeUndefined()
    expect(encodeMeld({kind:'closedKan',tiles:read('1111p'),from:1}, false)).toBeUndefined()
  })
  it('大三元包牌按最后的供牌者支付，关闭后不代填付款人', () => {
    const h: Hand = { ...sample(), tiles:read('234m88p'), melds:[
      {kind:'pon', tiles:read('555z'), from:1},
      {kind:'pon', tiles:read('666z'), from:2},
      {kind:'pon', tiles:read('777z'), from:3},
    ] }
    expect(score(h).result?.payments).toEqual([-16000,32000,-16000,0])
    h.melds[2].from = null
    expect(score(h).issue?.field).toBe('melds')
    expect(score(h,{...defaultRules(), pao:false}).result?.payments).toEqual([0,32000,-32000,0])
  })
  it('F001-E 点出缺牌、未知牌、牌数和局况冲突', () => {
    expect(palette.flat()).toHaveLength(37)
    expect(read('9m4z7z0p').map(dora)).toEqual(read('1m15z6p'))
    expect(fail({ tiles: ['1p', 'unknown'] })?.message).toContain('第 2 张')
    for (const input of [
      { tiles: read('234m') }, { tiles: read('77777z') }, { tiles: read('00p') },
      { tiles: read('55550s') }, { win: null }, { win: 14 }, { indicators: [] },
      { ippatsu: true }, { special: 'rinshan' }, { loser: 1 }, { honba: -1 }, { honba: 100 }, { sticks: 100 },
      { riichi: 1 }, { ura: ['2p'] }, { method: 'tsumo' }, { sticks: 1.1 },
      { melds: [{ kind: 'pon', tiles: read('333p'), from: null }] },
    ] satisfies Partial<Hand>[]) expect(fail(input)).toBeTruthy()
  })
})
