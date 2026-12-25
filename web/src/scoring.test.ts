import { describe, expect, it } from 'vitest'
import { defaultRules, encodeMeld, sample, score, type Hand } from './scoring'
import { dora, isFive, parseTiles as read, palette } from './tiles'

const play = (input: Partial<Hand> = {}) => score({ ...sample(), ...input }).result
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
  it('F001-E 点出缺牌、未知牌、牌数和局况冲突', () => {
    expect(palette.flat()).toHaveLength(37)
    expect(read('9m4z7z0p').map(dora)).toEqual(read('1m15z6p'))
    expect(fail({ tiles: ['1p', 'unknown'] })?.message).toContain('第 2 张')
    for (const input of [
      { tiles: read('234m') }, { tiles: read('77777z') }, { tiles: read('00p') },
      { tiles: read('55550s') }, { win: null }, { win: 14 }, { indicators: [] },
      { ippatsu: true }, { special: 'rinshan' }, { loser: 1 }, { honba: -1 },
      { riichi: 1 }, { ura: ['2p'] }, { method: 'tsumo' }, { sticks: 1.1 },
      { melds: [{ kind: 'pon', tiles: read('333p'), from: null }] },
    ] satisfies Partial<Hand>[]) expect(fail(input)).toBeTruthy()
  })
})
