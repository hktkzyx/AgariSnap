export type Suit = 'm' | 'p' | 's'
type Rank = 1 | 2 | 3 | 4 | 5 | 6 | 7
export type Tile = `${Rank | 0 | 8 | 9}${Suit}` | `${Rank}z`
export type Face = Tile | 'unknown'

export const winds = ['东', '南', '西', '北']
export const suits = { m: '万', p: '筒', s: '索', z: '字' } as const
export const numerals = '赤一二三四五六七八九'
export const honors = [...winds, '白', '发', '中']

export function isTile(tile: string): tile is Tile {
  return typeof tile === 'string' && /^(?:[0-9][mps]|[1-7]z)$/.test(tile)
}

export function label(tile: Face) {
  if (tile === 'unknown') return '未知牌'
  const [n, s] = tile
  if (s === 'z') return honors[+n - 1]
  return (n === '0' ? '赤五' : numerals[+n]) + suits[s as Suit]
}

export function normal(t: Tile) {
  return t.replace('0', '5') as Tile
}

export function isFive(t: Face) {
  return /^[05][mps]$/.test(t)
}

export function dora(t: Tile) {
  const [n, s] = normal(t)
  const next = s !== 'z' ? +n % 9 + 1 : +n <= 4 ? +n % 4 + 1 : (+n - 4) % 3 + 5
  return (next + s) as Tile
}

export function parseTiles(input: string): Tile[] {
  if (!/^(?:[0-9]+[mps]|[1-7]+z)+$/.test(input)) throw new Error('无效的牌谱')
  return [...input.matchAll(/(\d+)([mpsz])/g)].flatMap(([, digits, suit]) =>
    [...digits].map(n => (n + suit) as Tile))
}

export const palette = ['123456789m', '123456789p', '123456789s', '1234567z', '0m0p0s'].map(parseTiles)
