import { encodeMeld, meldSize, stockError, type Hand, type Kind, type Rules } from './scoring'
import { isFive, isTile, normal, type Tile } from './tiles'

// Clicking red selects a pon containing the red five. A kan uses all four copies.
export function repeatedTiles(kind: Exclude<Kind, 'chi'>, tile: Tile, red: boolean): Tile[] {
  const tiles = Array<Tile>(meldSize(kind)).fill(normal(tile))
  tiles[0] = tile
  if (tiles.length === 4 && red && isFive(tile) && tile[0] !== '0') {
    tiles[3] = ('0' + tile[1]) as Tile
  }
  return tiles
}

export interface RackSet {
  kind: 'chi' | 'pon' | 'kan'
  tiles: Tile[]
  indices: number[]
}

// A 14-tile rack can represent a kan with just three tiles. Take a fourth if
// actually present, otherwise add it when converting the set to a kan.
export function rackSets(h: Hand, rules: Rules, blocked: number[], picked?: number) {
  const rack = h.tiles.flatMap((tile, i) =>
    isTile(tile) && i !== h.win && !blocked.includes(i) ? [{ tile, i }] : [])
  if (picked !== undefined) rack.sort((a, b) => Number(b.i === picked) - Number(a.i === picked))
  const choices = new Map<string, RackSet>()
  function add(kind: RackSet['kind'], tiles: Tile[], indices: number[]) {
    if (picked !== undefined && !indices.includes(picked)) return
    const key = kind + tiles.slice().sort().join()
    if (!choices.has(key)) choices.set(key, { kind, tiles, indices })
  }
  for (const [a, first] of rack.entries()) {
    for (let b = a + 1; b < rack.length; b++) {
      for (let c = b + 1; c < rack.length; c++) {
        const group = [first, rack[b], rack[c]]
        const tiles = group.map(t => t.tile)
        const indices = group.map(t => t.i)
        if (tiles.every(t => normal(t) === normal(first.tile))) {
          if (!h.riichi) add('pon', tiles, indices)
          const copies = h.tiles.flatMap((t, i) =>
            isTile(t) && normal(t) === normal(first.tile) ? [i] : [])
          if (copies.length === 4) {
            if (copies.every(i => i !== h.win && !blocked.includes(i))) {
              add('kan', copies.map(i => h.tiles[i] as Tile), copies)
            }
          } else if (copies.length === 3) {
            const fourth = rules.red && isFive(first.tile) && tiles.every(t => t[0] !== '0')
              ? ('0' + first.tile[1]) as Tile : normal(first.tile)
            if (!stockError([...tiles, fourth], rules)) add('kan', [...tiles, fourth], indices)
          }
        } else if (!h.riichi && encodeMeld({ kind: 'chi', tiles, from: 3 })) {
          if (picked === undefined) tiles.sort((a,b) => +normal(a)[0] - +normal(b)[0])
          add('chi', tiles, indices)
        }
      }
    }
  }
  return [...choices.values()]
}
