import { describe, expect, it } from 'vitest'
import { referencePoints, yakuGroups } from './guide'
import { defaultRules, sample, score } from './scoring'

describe('日麻速查', () => {
  it('子家、庄家和两种和牌方式的支付与算分预览一致', () => {
    for (const dealer of [false,true]) for (const tsumo of [false,true]) for (const win of [0,1]) {
      const result = score({ ...sample(), win, winner:dealer ? 0 : 1,
        method:tsumo ? 'tsumo' : 'ron', loser:tsumo ? null : 2 }).result!
      const row = referencePoints(result.fu!,result.han!,dealer,tsumo,false)
      expect(row).toEqual(!tsumo ? [result.points] : dealer ? [-result.payments[1]]
        : [-result.payments[2],-result.payments[0]])
    }
  })
  it('过滤不成立的番符组合，支持切上、七对子、满贯至累计役满', () => {
    expect(referencePoints(20,3,false,false,false)).toEqual([])
    expect(referencePoints(25,2,false,true,false)).toEqual([])
    expect(referencePoints(25,2,false,false,false)).toEqual([1600])
    expect(referencePoints(30,4,false,false,false)).toEqual([7700])
    expect(referencePoints(30,4,false,false,true)).toEqual([8000])
    expect(referencePoints(60,3,true,false,true)).toEqual([12000])
    expect(referencePoints(40,4,true,true,false)).toEqual([4000])
    expect([5,6,8,11,13].map(han=>referencePoints(30,han,false,true,false)))
      .toEqual([[2000,4000],[3000,6000],[4000,8000],[6000,12000],[8000,16000]])
    expect(referencePoints(30,13,true,false,false)).toEqual([48000])
    expect(JSON.stringify(yakuGroups({...defaultRules(),doubleYakuman:false}))).not.toContain('双倍役满')
  })
})
