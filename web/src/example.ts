import { sample, score } from './scoring'

export function scoreExample(win: 2 | 3) {
  const { result } = score({ ...sample(), win: win - 2 })
  if (!result) throw new Error('示例牌无法结算')
  return { ...result, yaku: result.yaku.map(y => y.name) }
}
