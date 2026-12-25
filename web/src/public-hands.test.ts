import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { emptyHand, score } from './scoring'
import { parseTiles } from './tiles'

// Compared with the independent MahjongRepository Python calculator, not the detector.
const cases = readFileSync(new URL('../../docs/experiments/public-hands.csv', import.meta.url), 'utf8')
  .trim().split('\n').slice(1).map(line => line.split(','))
it('冻结的 100 手主样本与补充分组的四家支付', () => {
  const seen = new Set<string>()
  expect(cases.filter(c => c[1] === 'main')).toHaveLength(100)
  for (const [id, , , , , , , text, east, other] of cases) {
    const tiles = parseTiles(text)
    const key = tiles.slice().sort().join()
    expect(seen.has(key), id).toBe(false)
    seen.add(key)
    const result = score({ ...emptyHand(), tiles, win: 13, method:'tsumo', indicators:['1z'] })
    expect.soft(result.result?.payments,id).toEqual([-east, +east+2*+other, -other, -other])
  }
})

it('P142 第六张三万被读成二万时仍可和，必须提示该位置', () => {
  const actual = readFileSync(new URL('../../docs/experiments/public-results.csv', import.meta.url), 'utf8')
    .split('\n').find(line => line.startsWith('P142,'))!.split(',')
  expect(actual[2].split(' ')).toContain('6')
  const points = (tiles: string) => score({ ...emptyHand(), tiles: parseTiles(tiles), win: 13,
    method:'tsumo', indicators:['1z'] }).result?.points
  expect(points(actual[1])).toBe(16000)
  expect(points(cases.find(row => row[0] === 'P142')![7])).toBe(12000)
})
