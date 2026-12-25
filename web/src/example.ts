import Majiang from '@kobalab/majiang-core'

export type WinnerTile = 2 | 3

// The 13 tiles before ron and the winning tile must stay separate.
export function scoreExample(win: WinnerTile) {
  const man = win === 2 ? '34' : '24'
  const hand = Majiang.Shoupai.fromString('m' + man + 'p45688s345678')
  const params = Majiang.Util.hule_param({
    zhuangfeng: 0, menfeng: 1, baopai: ['z1'], changbang: 0, lizhibang: 0,
  })
  // South wins from West, South's next player (+).
  const result = Majiang.Util.hule(hand, 'm' + win + '+', params)
  if (!result?.defen || !result.hupai || !result.fenpei) {
    throw new Error('示例牌无法结算')
  }

  return {
    points: result.defen,
    payments: result.fenpei,
    han: result.fanshu,
    fu: result.fu,
    yaku: result.hupai.map(({ name }) => name),
    wait: win === 2 ? '两面' : '嵌张',
    explanation: win === 2
      ? '三四万等二万或五万。两面和牌，成立平和。'
      : '二四万只能等三万。嵌张加 2 符，32 符进位到 40 符。',
  }
}
