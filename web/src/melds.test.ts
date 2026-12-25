import { describe, expect, it } from 'vitest'
import { rackSets, repeatedTiles } from './melds'
import { defaultRules, emptyHand, encodeMeld, stockError, type Hand } from './scoring'
import { parseTiles as read } from './tiles'

const rules = defaultRules()
const hand = (s: string): Hand => ({ ...emptyHand(), tiles: read(s) })
describe('快速吃碰杠', () => {
  it('点一张生成整组，赤五与普通五使用同一副牌', () => {
    expect(repeatedTiles('pon','5m',true)).toEqual(read('555m'))
    expect(repeatedTiles('pon','0m',true)).toEqual(read('055m'))
    for (const kind of ['addedKan','openKan','closedKan'] as const) {
      expect(repeatedTiles(kind,'5z',true)).toEqual(read('5555z'))
      expect(repeatedTiles(kind,'5m',false)).toEqual(read('5555m'))
      for (const tile of ['0p','5p'] as const) {
        const tiles = repeatedTiles(kind,tile,true)
        expect(tiles.filter(t => t === '0p')).toHaveLength(1)
        expect(stockError(tiles,rules)).toBeUndefined()
        expect(encodeMeld({kind,tiles,from:kind === 'closedKan' ? null : 2})).toBeTruthy()
      }
    }
  })
  it('跨位置找顺子，区分赤五，排除和牌、未知牌、待核对牌及重复组合', () => {
    const h = hand('64405p123z')
    h.tiles.push('unknown')
    expect(rackSets(h,rules,[]).map(o=>o.tiles)).toEqual([read('406p'), read('456p')])
    h.win = 1
    expect(rackSets(h,rules,[4])).toEqual([{kind:'chi',tiles:read('406p'),indices:[0,2,3]}])
    expect(rackSets(h,rules,[2])).toEqual([])
    expect(rackSets(h,rules,[],1)).toEqual([])
    expect(rackSets(h,rules,[],2).every(o => o.indices.includes(2) && o.tiles[0] === '4p')).toBe(true)
  })
  it('三张可碰或补齐成杠，已有四张完整移出，立直只可暗杠', () => {
    expect(rackSets(hand('555m'),rules,[])).toEqual([
      {kind:'pon',tiles:read('555m'),indices:[0,1,2]},
      {kind:'kan',tiles:read('5550m'),indices:[0,1,2]},
    ])
    expect(rackSets(hand('505p'),rules,[])[1].tiles).toEqual(read('5055p'))
    const h = hand('0555s123m')
    const choices = rackSets(h,rules,[])
    expect(choices.filter(o => o.kind === 'pon')).toHaveLength(2)
    expect(rackSets({...h,riichi:1},rules,[])).toEqual([
      {kind:'kan',tiles:read('0555s'),indices:[0,1,2,3]},
    ])
    expect(rackSets({...h,win:0},rules,[]).some(o=>o.kind === 'kan')).toBe(false)
    expect(rackSets(h,rules,[1]).some(o=>o.kind === 'kan')).toBe(false)
  })
})
