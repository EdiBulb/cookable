import type { CookLog } from '../types'
import { dayLabel, startOfDay } from './expiry'
import type { Match } from './recommend'
import type { Lookup } from './progress'

/**
 * "오늘은 이거 어때요?" — 지금 만들 수 있는 요리 중 하나를 앱이 먼저 골라 준다.
 * 규칙으로 고르기 때문에 왜 이 요리인지 늘 한 줄로 말할 수 있다.
 */

const DAY = 864e5
/** 이 날짜 안에 해먹은 요리는 추천에서 뒤로 */
export const RECENT_DAYS = 3

export type ReasonKind = 'rescue' | 'wish' | 'quick' | 'new' | 'default'

export interface Scored {
  match: Match
  score: number
  kind: ReasonKind
  reason: string
}

export interface Alt {
  label: string
  match: Match
}

export interface PickContext {
  logs: CookLog[]
  /** 해볼 요리 */
  wishes: { recipeId?: string; name: string }[]
  lookup: Lookup
  now?: number
}

interface Past {
  /** 메뉴별 해먹은 횟수 */
  count: Map<string, number>
  /** 최근 RECENT_DAYS일 안에 해먹은 메뉴 */
  recent: Set<string>
}

const menuOf = (m: Match) => m.recipe.baseId ?? m.recipe.id

export function pastOf(logs: CookLog[], lookup: Lookup, now = Date.now()): Past {
  const count = new Map<string, number>()
  const recent = new Set<string>()
  const since = startOfDay(now) - (RECENT_DAYS - 1) * DAY
  for (const log of logs) {
    const menu = log.menu ?? lookup(log.recipeId)?.menu ?? log.recipeId
    count.set(menu, (count.get(menu) ?? 0) + 1)
    if (log.at >= since) recent.add(menu)
  }
  return { count, recent }
}

/** 평일 저녁(오후 4시~10시)에는 금방 되는 요리를 조금 더 권한다 */
function isWeekdayEvening(now: number): boolean {
  const d = new Date(now)
  const day = d.getDay()
  return day >= 1 && day <= 5 && d.getHours() >= 16 && d.getHours() < 22
}

/** 같은 날에는 같은 추천, 날이 바뀌면 동점인 요리끼리 순서가 바뀌게 하는 작은 값 (0~1) */
function dailyJitter(id: string, now: number): number {
  let h = Math.floor(startOfDay(now) / DAY)
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0
  return (h % 1000) / 1000
}

/** 지금 만들 수 있는 요리에 점수를 매겨 높은 순으로 */
export function rankPicks(canCook: Match[], ctx: PickContext): Scored[] {
  const now = ctx.now ?? Date.now()
  const past = pastOf(ctx.logs, ctx.lookup, now)
  const wishIds = new Set(ctx.wishes.map((w) => w.recipeId).filter(Boolean))
  const wishNames = new Set(ctx.wishes.map((w) => w.name))
  const evening = isWeekdayEvening(now)
  const hasHistory = past.count.size > 0

  return canCook
    .map((match) => {
      const { recipe, uses = [] } = match
      const menu = menuOf(match)
      const parts: Record<Exclude<ReasonKind, 'default'>, number> = {
        // 급할수록 크게: 오늘까지 12, 내일 9, …
        rescue: uses.reduce((s, u) => s + (4 - u.days) * 3, 0),
        wish: wishIds.has(recipe.id) || wishNames.has(recipe.name) ? 6 : 0,
        quick: evening && recipe.minutes <= 20 ? 3 : 0,
        // 기록이 있는 사람에게만: 아직 안 해 본 요리를 살짝 권한다
        new: hasHistory && !past.count.has(menu) ? 1 : 0,
      }
      const penalty = past.recent.has(menu) ? 12 : 0
      const score =
        parts.rescue + parts.wish + parts.quick + parts.new - penalty + (match.needed.length - match.missing.length) * 0.2 + dailyJitter(recipe.id, now) * 2
      const top = (Object.entries(parts) as [Exclude<ReasonKind, 'default'>, number][]).sort((a, b) => b[1] - a[1])[0]
      const kind: ReasonKind = top[1] > 0 ? top[0] : 'default'
      return { match, score, kind, reason: reasonText(kind, match) }
    })
    .sort((a, b) => b.score - a.score)
}

function reasonText(kind: ReasonKind, m: Match): string {
  const u = m.uses?.[0]
  switch (kind) {
    case 'rescue':
      return u ? `${u.name} ${dayLabel(u.days)} · 먼저 먹어요` : '먼저 먹을 재료를 써요'
    case 'wish':
      return '해볼 요리에 담아 둔 요리'
    case 'quick':
      return `${m.recipe.minutes}분이면 끝나요`
    case 'new':
      return '아직 안 해 본 요리'
    default:
      return '지금 있는 재료만으로 돼요'
  }
}

/**
 * 추천 옆에 붙일 "성격이 다른" 후보 최대 2개.
 * 비슷한 요리 여러 개를 비교하는 대신 기준 하나(더 빨리 / 안 해 본 / 다른 종류)만 고르면 되게.
 */
export function altsFor(main: Scored, ranked: Scored[], ctx: PickContext): Alt[] {
  const past = pastOf(ctx.logs, ctx.lookup, ctx.now ?? Date.now())
  const rest = ranked.filter((s) => s.match.recipe.id !== main.match.recipe.id && !past.recent.has(menuOf(s.match)))
  const alts: Alt[] = []
  const taken = new Set<string>()
  const add = (label: string, s: Scored | undefined) => {
    if (!s || taken.has(s.match.recipe.id) || alts.length >= 2) return
    taken.add(s.match.recipe.id)
    alts.push({ label, match: s.match })
  }

  const fastest = [...rest].sort((a, b) => a.match.recipe.minutes - b.match.recipe.minutes)[0]
  if (fastest && fastest.match.recipe.minutes < main.match.recipe.minutes) add('더 빨리', fastest)
  if (past.count.size > 0 && past.count.has(menuOf(main.match))) {
    add('안 해 본 요리', rest.find((s) => !past.count.has(menuOf(s.match))))
  }
  const types = new Set([main.match.recipe.type, ...alts.map((a) => a.match.recipe.type)])
  const other = rest.find((s) => !taken.has(s.match.recipe.id) && !types.has(s.match.recipe.type))
  add(other ? other.match.recipe.type : '', other)
  // 그래도 비면 점수 높은 순으로
  for (const s of rest) add('이것도 돼요', s)
  return alts
}

/** "또 해먹기": 두 번 이상 해먹었고 지금 만들 수 있는 요리 (자주 한 순, 최근에 먹은 건 빼고) */
export function cookAgain(canCook: Match[], ctx: PickContext, exclude: Set<string>, limit = 3): Match[] {
  const past = pastOf(ctx.logs, ctx.lookup, ctx.now ?? Date.now())
  return canCook
    .filter((m) => !exclude.has(m.recipe.id) && (past.count.get(menuOf(m)) ?? 0) >= 2 && !past.recent.has(menuOf(m)))
    .sort((a, b) => (past.count.get(menuOf(b)) ?? 0) - (past.count.get(menuOf(a)) ?? 0))
    .slice(0, limit)
}

/** 목록에서도 최근에 해먹은 요리는 뒤로 (나머지 순서는 그대로) */
export function demoteRecent(matches: Match[], ctx: PickContext): Match[] {
  const past = pastOf(ctx.logs, ctx.lookup, ctx.now ?? Date.now())
  return [...matches.filter((m) => !past.recent.has(menuOf(m))), ...matches.filter((m) => past.recent.has(menuOf(m)))]
}
