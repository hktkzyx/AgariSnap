import { countOK, defaultRules, emptyHand, score, stockError, type Hand, type Score } from './scoring'
import { winds, numerals, type Tile } from './tiles'

export const seats = [0, 1, 2, 3]
export const seat = (player: number, dealer: number) => (player - dealer + 4) % 4
export const player = (wind: number, dealer: number) => (wind + dealer) % 4
export const formats = [
  { rounds: 1, name: '东风战' }, { rounds: 2, name: '半庄' },
  { rounds: 4, name: '全庄' }, { rounds: 0, name: '无限循环' },
]
export const formatName = (rounds: number) => formats.find(f => f.rounds === rounds)?.name
const roundWind = (s: State) => Math.floor(s.round / 4) % 4
export function roundLabel(s: State) {
  const cycle = Math.floor(s.round / 16) + 1
  return (cycle > 1 ? '第 ' + cycle + ' 圈 · ' : '') + winds[roundWind(s)] + numerals[s.round % 4 + 1] + '局'
}
// These presets cover table points and placement only. Leave hand rules and
// match length under the players' control.
interface Preset {
  name: string; start: number; target: number; oka: number; uma: number[]; ties: 'seat' | 'share'
}
export const presets: Preset[] = [
  { name: '天凤', start: 25000, target: 30000, oka: 20, uma: [20, 10, -10, -20], ties: 'seat' },
  { name: '雀魂', start: 25000, target: 25000, oka: 0, uma: [15, 5, -5, -15], ties: 'seat' },
  { name: 'M 联赛', start: 25000, target: 30000, oka: 20, uma: [30, 10, -10, -30], ties: 'share' },
  { name: 'WRC', start: 30000, target: 30000, oka: 0, uma: [15, 5, -5, -15], ties: 'share' },
]
export function settlement(p: Preset) {
  return {
    start: p.start, target: p.target, endTarget: 30000, oka: p.oka,
    uma: [...p.uma], ties: p.ties, rounding: 'tenth' as 'tenth' | 'integer' | 'exact',
  }
}
export function defaults() {
  return {
    names: ['玩家一', '玩家二', '玩家三', '玩家四'], first: 0, rounds: 2,
    ...settlement(presets[0]),
    drawPool: 3000, repeat: 'tenpai' as 'tenpai' | 'win' | 'always',
    bust: true, extension: true, agariYame: true,
    maxWinners: 3, honbaOnce: true, rules: defaultRules(),
  }
}
// Older v1 books used the PT return score as the threshold for overtime too.
export type Config = Omit<ReturnType<typeof defaults>, 'endTarget'> & { endTarget?: number }
export const threshold = (c: Config) => c.endTarget === undefined ? c.target : c.endTarget
export function presetName(c: Config) {
  return presets.find(p => c.start === p.start && c.target === p.target && c.oka === p.oka &&
    p.uma.every((v,i) => c.uma[i] === v) && c.ties === p.ties &&
    c.rounding === 'tenth' && threshold(c) === 30000)?.name ?? '自定义'
}
export type Action =
  | { type: 'riichi'; who: number; level: 1 | 2 }
  | { type: 'win'; hands: Hand[] }
  | { type: 'draw'; tenpai: number[] }
  | { type: 'abort' | 'end' | 'undo' }
export type Entry = Action & { id: string }
export type Book = { version: 1; id: string; config: Config; entries: Entry[] }
export interface State {
  points: number[]
  round: number
  dealer: number
  honba: number
  sticks: number
  riichi: number[]
  finished: boolean
}
export interface RecordLine {
  id: string; label: string; delta: number[]; before: State; after: State
  entry: Entry; wins: { who: number; hand: Hand; result: Score }[]
}

function requireValid(value: unknown, message: string): asserts value {
  if (!value) throw new Error(message)
}
const four = (a: unknown): a is unknown[] => Array.isArray(a) && a.length === 4
const validPT = (n: number) => Number.isFinite(n) && Math.abs(n) <= 1000
const validSeat = (i: number) => countOK(i, 3)
const unique = (values: unknown[]) => new Set(values).size === values.length
const validId = (id: unknown) => typeof id === 'string' && /^[a-zA-Z0-9_-]{1,80}$/.test(id)

export function checkConfig(c: Config) {
  requireValid(four(c.names) && unique(c.names) && c.names.every(n =>
    typeof n === 'string' && n.trim() === n && n.length >= 1 && n.length <= 16), '请填写四个不同的玩家名，最多 16 个字')
  requireValid(validSeat(c.first) && formatName(c.rounds), '起庄或场数无效')
  requireValid([c.start, c.target, threshold(c)].every(n => countOK(n, 1000000) && n >= 1000 && n % 100 === 0), '起始分、返点和终局线须为 100 的整数倍，至少 1000 点')
  requireValid(four(c.uma) && c.uma.every(validPT) && validPT(c.oka), '请核对顺位马与头名奖励')
  requireValid([0, 3000].includes(c.drawPool) && ['tenpai', 'win', 'always'].includes(c.repeat)
    && ['seat','share'].includes(c.ties) && ['tenth','integer','exact'].includes(c.rounding)
    && [1,2,3].includes(c.maxWinners), '流局、荣和或顺位规则无效')
  const keys = Object.keys(defaultRules()) as (keyof typeof c.rules)[]
  requireValid([c.bust,c.extension,c.agariYame,c.honbaOnce,...keys.map(
    key => key === 'allowNoYaku' && !Object.hasOwn(c.rules,key) ? false : c.rules[key]
  )].every(x => typeof x === 'boolean'), '缺少牌桌规则')
}

export function start(config: Config): Book {
  checkConfig(config)
  return { id: crypto.randomUUID(), version: 1, config: JSON.parse(JSON.stringify(config)), entries: [] }
}

export function handFor(state: State, who: number): Hand {
  return { ...emptyHand(), winner: seat(who, state.dealer), wind: roundWind(state),
    riichi: state.riichi[who], honba: state.honba, sticks: state.sticks }
}

function order(points: number[], c: Config) {
  return seats.slice().sort((a, b) => points[b] - points[a] || seat(a, c.first) - seat(b, c.first))
}

export function ranking(points: number[], c: Config) {
  const sorted = order(points, c)
  return sorted.map((who, i) => {
    const ranks = c.ties === 'share' ? seats.filter(j => points[sorted[j]] === points[who]) : [i]
    const bonus = ranks.reduce((sum, rank) => sum + c.uma[rank] + (rank === 0 ? c.oka : 0), 0) / ranks.length
    const raw = (points[who] - c.target) / 1000 + bonus
    const unit = c.rounding === 'integer' ? 1 : c.rounding === 'tenth' ? 10 : 0
    const pt = unit ? Math.sign(raw) * Math.round((Math.abs(raw) + 1e-9) * unit) / unit : raw
    return { who, rank: ranks[0] + 1, points: points[who], pt }
  })
}

function payWinners(s: State, c: Config, hands: Hand[]) {
  requireValid(Array.isArray(hands) && hands.length > 0 && hands.length <= c.maxWinners, '请核对桌规允许的和牌人数')
  // Earlier v1 books stored the opt-in on individual winners. Honor it only
  // when replaying a book without the table rule, never on a new table.
  const legacyNoYaku = (h: { special: string }) => !Object.hasOwn(c.rules,'allowNoYaku') && h.special === 'noYaku'
  const special = (h: Hand) => legacyNoYaku(h) ? '' : h.special
  const first = hands[0]
  const loser = first.loser
  const ordered = hands.slice().sort((a, b) => seat(a.winner, loser!) - seat(b.winner, loser!))
  requireValid(unique(hands.map(h => h.winner)), '同一家不能重复和牌')
  const joint: Tile[] = [...first.indicators, ...(hands.find(h => h.riichi)?.ura ?? [])]
  const winners = ordered.map((h, i) => {
    const who = player(h.winner, s.dealer)
    requireValid(h.wind === roundWind(s) && h.riichi === s.riichi[who]
      && h.honba === s.honba && h.sticks === s.sticks, '局况已变化，请重新录入')
    if (hands.length > 1) {
      requireValid(h.method === 'ron' && h.loser === loser && h.tiles[h.win!] === first.tiles[first.win!]
        && h.indicators.join() === first.indicators.join()
        && (!h.riichi || h.ura.join() === hands.find(other => other.riichi)!.ura.join())
        && special(h) === special(first), '多人荣和需同一放铳者、和牌张、指示牌和特殊和牌条件')
    }
    const rules = legacyNoYaku(h) ? { ...c.rules, allowNoYaku:true } : c.rules
    const preview = score({ ...h, special:special(h), sticks: i ? 0 : s.sticks,
      honba: i && c.honbaOnce ? 0 : s.honba }, rules, s.dealer, s)
    if (preview.issue) throw new Error(preview.issue.message)
    // A single physical discard can complete several hands.
    joint.push(...h.tiles.filter((_, j) => !i || j !== h.win) as Tile[], ...h.melds.flatMap(m => m.tiles))
    s.points = s.points.map((p, j) => p + preview.result.payments[j])
    return { who, hand:h, result:preview.result }
  })
  const error = stockError(joint, c.rules)
  requireValid(!error, '合并和牌后，' + error)
  s.sticks = 0
  return winners
}

function settle(s: State, c: Config) {
  // Leftover riichi sticks go to the leading player, breaking ties by starting seat.
  s.points[order(s.points, c)[0]] += s.sticks * 1000
  s.sticks = 0
  s.riichi.fill(0)
  s.finished = true
}

function advance(s: State, c: Config, repeat: boolean, draw: boolean) {
  s.riichi.fill(0)
  if (c.rounds !== 0) {
    const last = 4 * c.rounds - 1
    const leader = order(s.points, c)[0]
    const reached = s.points[leader] >= threshold(c)
    const canExtend = c.extension && c.rounds < 4 && s.round < last + 4
    if ((c.bust && Math.min(...s.points) < 0)
      || (s.round >= last && repeat && reached && leader === s.dealer && c.agariYame)
      || (s.round >= last && !repeat && (reached || !canExtend))) {
      settle(s, c)
      return
    }
  }
  s.honba = repeat || draw ? s.honba + 1 : 0
  if (!repeat) {
    s.round++
    s.dealer = player(1, s.dealer)
  }
}

function step(before: State, c: Config, e: Entry): RecordLine {
  requireValid(!before.finished, '牌局已结束')
  const s = { ...before, points: before.points.slice(), riichi: before.riichi.slice() }
  let label: string
  let wins: RecordLine['wins'] = []
  switch (e.type) {
    case 'riichi':
      requireValid(validSeat(e.who) && [1,2].includes(e.level) && !s.riichi[e.who] && s.points[e.who] >= 1000, '无法重复立直或点数不足')
      s.riichi[e.who] = e.level
      s.sticks++
      s.points[e.who] -= 1000
      label = c.names[e.who] + (e.level === 2 ? ' 双立直' : ' 立直')
      break
    case 'win': {
      wins = payWinners(s, c, e.hands)
      label = wins.map(w => c.names[w.who]).join('、') + (e.hands[0].method === 'ron' ?
        ' 荣和 · ' + c.names[player(e.hands[0].loser!, s.dealer)] + '放铳' : ' 自摸')
      advance(s, c, wins.some(w => w.who === s.dealer), false)
      break
    }
    case 'draw': {
      const t = e.tenpai
      requireValid(Array.isArray(t) && t.every(validSeat) && unique(t), '听牌名单有误')
      requireValid(seats.every(i => !s.riichi[i] || t.includes(i)), '已立直的玩家必须听牌')
      if (t.length && t.length < 4) {
        s.points = s.points.map((p, i) => p + (t.includes(i) ? c.drawPool / t.length : -c.drawPool / (4 - t.length)))
      }
      label = '荒牌流局 · ' + (t.length ? t.map(i => c.names[i]).join('、') + '听牌' : '全员未听')
      advance(s, c, c.repeat === 'always' || (c.repeat === 'tenpai' && t.includes(s.dealer)), true)
      break
    }
    case 'abort':
      label = '途中流局 · 连庄'
      s.honba++
      s.riichi.fill(0)
      break
    case 'end':
      label = '终局结算'
      settle(s, c)
      break
    default: throw new Error('未知的账本操作')
  }
  requireValid(s.points.reduce((sum,p) => sum + p, s.sticks * 1000) === c.start * 4, '点数不守恒')
  if (c.rounds !== 0) requireValid(countOK(s.honba,99) && countOK(s.sticks,99), '本场、供托超过 99')
  if (e.type !== 'end') label = `${roundLabel(before)} · ${before.honba} 本场 · ${label}`
  return { id: e.id, label, before, after:s, entry:e, wins,
    delta: s.points.map((p,i) => p - before.points[i]) }
}

export function replay(book: Book) {
  requireValid(book.version === 1 && validId(book.id) && Array.isArray(book.entries)
    && (book.config.rounds === 0 || book.entries.length <= 5000), '不支持此账本格式或版本')
  checkConfig(book.config)
  const initial: State = {
    points: seats.map(() => book.config.start), round: 0, dealer: book.config.first,
    honba: 0, sticks: 0, riichi: [0,0,0,0], finished: false,
  }
  const lines: RecordLine[] = []
  const ids = new Set<string>()
  for (const e of book.entries) {
    requireValid(validId(e.id) && !ids.has(e.id), '账本操作编号重复或无效')
    ids.add(e.id)
    if (e.type === 'undo') requireValid(lines.pop(), '没有可撤销的操作')
    else lines.push(step(lines.at(-1)?.after ?? initial, book.config, e))
  }
  return { lines, state: lines.at(-1)?.after ?? initial }
}

export function append(book: Book, entry: Entry): Book {
  if (book.entries.some(e => e.id === entry.id)) return book
  const next = { ...book, entries: [...book.entries, entry] }
  replay(next)
  return next
}
