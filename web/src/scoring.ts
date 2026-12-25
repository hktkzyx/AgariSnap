import Majiang from '@kobalab/majiang-core'
import { isFive, isTile, label, normal, parseTiles, type Face, type Tile } from './tiles'

export const kinds = { chi: '吃', pon: '碰', openKan: '明杠', addedKan: '加杠', closedKan: '暗杠' }
export type Kind = keyof typeof kinds
export interface Meld {
  kind: Kind
  tiles: Tile[]
  // Clockwise from the winner. The first tile is the called tile, the last is the added tile.
  from: number | null
}
export const meldSize = (kind: Kind) => kind === 'chi' || kind === 'pon' ? 3 : 4
export interface Hand {
  tiles: Face[]
  win: number | null
  melds: Meld[]
  indicators: Tile[]
  ura: Tile[]
  wind: number
  winner: number
  method: '' | 'ron' | 'tsumo'
  loser: number | null
  honba: number
  sticks: number
  riichi: number
  ippatsu: boolean
  special: '' | 'last' | 'rinshan' | 'chankan' | 'first'
}
export const defaultRules = () => ({
  red: true, openTanyao: true, ura: true, doubleYakuman: true, kiriage: false, pao: true, allowNoYaku: false,
})
export type Rules = ReturnType<typeof defaultRules>

export const emptyHand = (): Hand => ({
  tiles: [], win: null, melds: [], indicators: [], ura: [],
  wind: 0, winner: 1, method: '', loser: null, honba: 0, sticks: 0,
  riichi: 0, ippatsu: false, special: '',
})
export const sample = (): Hand => ({
  ...emptyHand(), tiles: parseTiles('234m45688p345678s'), win: 0,
  method: 'ron', loser: 2, indicators: ['1z'],
})

export type Field = 'tiles' | 'win' | 'melds' | 'indicators' | 'ura' | 'round' | 'method' | 'loser' | 'special' | 'rules'
export interface Issue { field: Field; message: string }
export interface Score {
  points: number
  payments: number[]
  han?: number
  fu?: number
  yakuman?: number
  yaku: { name: string; fanshu: number | string }[]
}
export type Preview = { issue: Issue; result?: never } | { result: Score; issue?: never }
const problem = (field: Field, message: string): Preview => ({ issue: { field, message } })
const direction = ['', '+', '=', '-']
const coreTile = (t: Tile) => t[1] + t[0]
export const countOK = (n: number, max: number) => Number.isInteger(n) && n >= 0 && n <= max
export const targetSize = (h: Hand) => 14 - 3 * h.melds.length

export function needsSource(kind: Kind) {
  return kind === 'pon' || kind === 'openKan' || kind === 'addedKan'
}

export function encodeMeld({ kind, tiles, from }: Meld, pao = true) {
  if (!Object.hasOwn(kinds, kind) || !Array.isArray(tiles) || tiles.length !== meldSize(kind)
      || tiles.some(t => !isTile(t) || t[1] !== tiles[0][1])) return
  // The core accepts both pon and chi from the left. Respect the kind selected in the UI.
  const same = tiles.every(t => normal(t) === normal(tiles[0]))
  if ((kind === 'chi') === same) return
  const digits = tiles.map(t => t[0])
  if (kind === 'closedKan') {
    if (from !== null) return
  } else {
    if (kind === 'chi' && from !== 3) return
    // The core needs a direction to mark an open set. A placeholder is safe only
    // when responsibility payments are disabled. Keep null in the actual book.
    if (from === null && !pao && needsSource(kind)) from = 3
    if (!from || !countOK(from, 3)) return
    const called = digits.shift()! + direction[from]
    digits.splice(kind === 'addedKan' ? 2 : digits.length, 0, called)
  }
  return Majiang.Shoupai.valid_mianzi(tiles[0][1] + digits.join(''))
}

// The physical set is shared by the hand, all calls and both rows of indicators.
export function stockError(tiles: Tile[], rules: Rules) {
  const seen = new Map<string, number>()
  for (const t of tiles) {
    if (!isTile(t)) return '牌种无效'
    const n = (seen.get(t) ?? 0) + 1
    seen.set(t, n)
    if (n + (isFive(t) ? seen.get((t[0] === '0' ? '5' : '0') + t[1]) ?? 0 : 0) > 4) {
      return label(normal(t)) + '超过 4 张'
    }
    if (t[0] === '0' && n > Number(rules.red)) return '赤五数量超出桌规'
    if (rules.red && isFive(t) && t[0] === '5' && n > 3) return label(t) + '有一张应为赤五，请核对桌规'
  }
}

function tableOrder(payments: number[], dealer: number) {
  return payments.map((_, i) => payments[(i + 4 - dealer) % 4])
}

function scoreNoYaku(h: Hand, dealer: number): Score {
  const payments = [0, 0, 0, 0]
  let points = 0
  if (h.method === 'ron') {
    points = h.winner === 0 ? 800 : 500
    payments[h.loser!] = -points - h.honba * 300
  } else {
    for (let seat = 0; seat < 4; seat++) {
      if (seat === h.winner) continue
      const share = h.winner === 0 || seat === 0 ? 300 : 200
      payments[seat] = -share - h.honba * 100
      points += share
    }
  }
  payments[h.winner] = points + h.honba * 300 + h.sticks * 1000
  return { points, han: 0, fu: 30, yaku: [], payments: tableOrder(payments, dealer) }
}

// Manual input is capped at 99. A long-running table can supply higher counters
// from its replayed state, including zeroed shares for multiple winners.
export function score(h: Hand, rules = defaultRules(), dealer = 0, table?: Pick<Hand, 'honba' | 'sticks'>): Preview {
  const melds: string[] = []
  if (h.melds.length > 4) return problem('melds', '最多 4 组副露或杠')
  for (const [i, m] of h.melds.entries()) {
    if (rules.pao && needsSource(m.kind) && m.from === null) {
      return problem('melds', '已开启包牌，请补选第 ' + (i + 1) + ' 组的来源')
    }
    const code = encodeMeld(m, rules.pao)
    if (!code) return problem('melds', '第 ' + (i + 1) + ' 组牌或来源有误')
    melds.push(code)
  }
  const unknown = h.tiles.findIndex(t => !isTile(t))
  if (unknown >= 0) return problem('tiles', '请确认第 ' + (unknown + 1) + ' 张未知牌')
  const tiles = h.tiles as Tile[]
  const all = [...tiles, ...h.melds.flatMap(m => m.tiles)]
  const stock = stockError(all, rules)
  if (stock) return problem('tiles', stock + '，请核对手牌和副露')
  const missing = targetSize(h) - tiles.length
  if (missing) return problem('tiles', missing > 0
    ? '还需 ' + missing + ' 张，含和牌张。可从手牌选择吃碰杠'
    : '多出 ' + -missing + ' 张，请移除重复牌或已录副露')
  if (h.win === null || !countOK(h.win, tiles.length - 1)) return problem('win', '点手牌，指定最后和的那张牌')
  if (!countOK(dealer, 3) || !countOK(h.wind, 3) || !countOK(h.winner, 3)
      || !countOK(h.honba, table?.honba ?? 99) || !countOK(h.sticks, table?.sticks ?? 99)) {
    return problem('round', '请核对场风、自风、本场与供托')
  }
  if (h.method !== 'ron' && h.method !== 'tsumo') return problem('method', '请选择荣和或自摸')
  const ron = h.method === 'ron'
  if (ron && (h.loser === null || !countOK(h.loser, 3) || h.winner === h.loser)) return problem('loser', '请选择另一家放铳')
  if (!ron && h.loser !== null) return problem('loser', '自摸不能指定放铳者')
  const kans = h.melds.filter(m => meldSize(m.kind) === 4).length
  if (!countOK(h.riichi, 2) || (h.riichi && h.melds.some(m => m.kind !== 'closedKan'))) return problem('special', '只有门清可以立直')
  if (typeof h.ippatsu !== 'boolean' || (h.ippatsu && (!h.riichi || h.special === 'rinshan'))) return problem('special', '一发需要立直，不能与岭上同时成立')
  if (!['', 'rinshan', 'chankan', 'last', 'first'].includes(h.special)) return problem('special', '特殊和牌条件有误')
  if (h.special === 'rinshan' && (ron || !kans)) return problem('special', '岭上开花需要开杠并自摸')
  if (h.special === 'chankan' && !ron) return problem('special', '抢杠必须荣和')
  if (h.special === 'first' && (ron || h.riichi || melds.length || h.indicators.length > 1)) return problem('special', '天和或地和须为首巡无鸣牌、未立直的自摸')
  if (h.indicators.length < 1 + kans || h.indicators.length > 5) return problem('indicators', '需 ' + (1 + kans) + ' 至 5 张表宝牌指示牌，含杠宝牌')
  if (h.ura.length !== (h.riichi && rules.ura ? h.indicators.length : 0)) return problem('ura', h.riichi && rules.ura ? '里、表指示牌数量应相同' : '未立直或关闭里宝牌，请移除里指示牌')
  for (const field of ['indicators', 'ura'] as const) {
    all.push(...h[field])
    const error = stockError(all, rules)
    if (error) return problem(field, '算上指示牌后，' + error)
  }

  const won = coreTile(tiles[h.win])
  const concealed = tiles.filter((_, i) => i !== h.win).map(coreTile).join('') + (ron ? '' : won)
  const hand = Majiang.Shoupai.fromString([concealed, ...melds].join(','))
  const param = Majiang.Util.hule_param({
    rule: Majiang.rule({
      'クイタンあり': rules.openTanyao, 'ダブル役満あり': rules.doubleYakuman,
      '切り上げ満貫あり': rules.kiriage, '役満パオあり': rules.pao,
    }),
    menfeng: h.winner, zhuangfeng: h.wind, changbang: h.honba, lizhibang: h.sticks,
    baopai: h.indicators.map(coreTile), fubaopai: h.ura.map(coreTile),
    lizhi: h.riichi, yifa: h.ippatsu, lingshang: h.special === 'rinshan',
    qianggang: h.special === 'chankan', haidi: h.special === 'last' ? (ron ? 2 : 1) : 0,
    tianhu: h.special === 'first' ? (h.winner === 0 ? 1 : 2) : 0,
  })
  const source = ron ? won + direction[(h.loser! - h.winner + 4) % 4] : null
  const r = Majiang.Util.hule(hand, source, param)
  if (!r) return problem('tiles', '牌型未和，请核对手牌、和牌张及副露')
  if (r.defen === 0 && rules.allowNoYaku === true) return { result: scoreNoYaku(h, dealer) }
  if (!r.defen || !r.hupai || !r.fenpei) return problem('rules', table
    ? '本桌不允许无役，宝牌不能单独成役'
    : '无役，宝牌不能单独成役。可在桌规中开启「允许无役」')
  const payments = tableOrder(r.fenpei, dealer)
  const names: Record<string, string> = {
    '赤ドラ': '赤宝牌', 'ドラ': '宝牌', '裏ドラ': '里宝牌', '門前清自摸和': '门清自摸',
    'ダブル立直': '双立直', '一発': '一发', '七対子': '七对子', '国士無双': '国士无双',
    '国士無双十三面': '国士无双十三面', '嶺上開花': '岭上开花', '槍槓': '抢杠',
    '三色同順': '三色同顺', '一気通貫': '一气通贯', '対々和': '对对和', '四暗刻単騎': '四暗刻单骑',
    '三槓子': '三杠子', '四槓子': '四杠子', '混全帯幺九': '混全带幺九', '純全帯幺九': '纯全带幺九',
    '混老頭': '混老头', '清老頭': '清老头', '緑一色': '绿一色', '河底撈魚': '河底捞鱼',
    '九蓮宝燈': '九莲宝灯', '純正九蓮宝燈': '纯正九莲宝灯', '翻牌 發': '役牌 发',
  }
  return { result: {
    points: r.defen, han: r.fanshu, fu: r.fu, yakuman: r.damanguan, payments,
    yaku: r.hupai.map(y => ({ ...y, name: names[y.name] ?? y.name
      .replace('場風', '场风').replace('自風', '自风').replace('東', '东').replace('翻牌', '役牌') })),
  } }
}
