import type { FridgeItem, Recipe } from '../types'
import { dayLabel, daysLeft, startOfDay } from './expiry'
import { pastOf, type PickContext } from './pick'
import { STAPLES, normalize } from './recommend'

/**
 * 이번 주 식단: 날짜 × 끼니 칸에 요리를 넣는다.
 * 칸은 직접 고르거나(잠김), 규칙으로 자동으로 채운다(다시 짜면 바뀜).
 */

export type Meal = 'breakfast' | 'lunch' | 'dinner'
export const MEALS: Meal[] = ['breakfast', 'lunch', 'dinner']
export const MEAL_LABEL: Record<Meal, string> = { breakfast: '아침', lunch: '점심', dinner: '저녁' }

/** recipe = 요리, out = 외식·약속, leftover = 남은 음식, text = 직접 적은 메뉴 */
export type SlotKind = 'recipe' | 'out' | 'leftover' | 'text'

export interface PlanSlot {
  /** 그날 날짜 'YYYY-MM-DD' (기기 시간 기준) */
  date: string
  meal: Meal
  kind: SlotKind
  recipeId?: string
  text?: string
  /** 자동으로 넣은 칸 (다시 짜면 바뀜). 직접 고른 칸은 그대로 둔다 */
  auto?: boolean
  done?: boolean
  /** 자동으로 넣은 이유 한 줄 */
  why?: string
}

const DAY = 864e5
const DAY_NAMES = ['일', '월', '화', '수', '목', '금', '토']

export function dateKey(t: number): string {
  const d = new Date(t)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export function keyToTime(key: string): number {
  const [y, m, d] = key.split('-').map(Number)
  return new Date(y, m - 1, d).getTime()
}

export function addDays(key: string, n: number): string {
  const d = new Date(keyToTime(key))
  d.setDate(d.getDate() + n)
  return dateKey(d.getTime())
}

/** 그 날짜가 들어 있는 주의 월~일 */
export function weekOf(t: number): string[] {
  const d = new Date(startOfDay(t))
  const back = (d.getDay() + 6) % 7 // 월요일까지 며칠 전인지
  const monday = addDays(dateKey(d.getTime()), -back)
  return Array.from({ length: 7 }, (_, i) => addDays(monday, i))
}

export const dayName = (key: string) => DAY_NAMES[new Date(keyToTime(key)).getDay()]

/** 오늘부터 며칠 뒤인지 (지난 날은 음수) */
export function daysFromToday(key: string, now = Date.now()): number {
  return Math.round((keyToTime(key) - startOfDay(now)) / DAY)
}

export const slotKey = (s: Pick<PlanSlot, 'date' | 'meal'>) => `${s.date}|${s.meal}`
const order = (s: Pick<PlanSlot, 'date' | 'meal'>) => `${s.date}|${MEALS.indexOf(s.meal)}`
export const sortSlots = (slots: PlanSlot[]) => [...slots].sort((a, b) => order(a).localeCompare(order(b)))

/** 지금 시각의 끼니 */
export function mealAt(now = Date.now()): Meal {
  const h = new Date(now).getHours()
  return h < 10 ? 'breakfast' : h < 15 ? 'lunch' : 'dinner'
}

// ---------- 재료가 줄어드는 것을 흉내 내기 ----------

interface Stock {
  level: number
  /** 오늘부터 며칠 남았는지. null = 날짜를 세지 않는 재료 */
  days: number | null
  /** 쓸 때마다 한 단계씩 줄어드는 재료인지 (양념·찬장 재료는 줄이지 않는다) */
  fresh: boolean
}

function stockOf(fridge: FridgeItem[], now: number): Map<string, Stock> {
  const stock = new Map<string, Stock>()
  for (const f of fridge) {
    if (f.level <= 0) continue
    stock.set(normalize(f.name), { level: f.level, days: daysLeft(f, now), fresh: f.category !== 'sauce' && f.place !== 'pantry' })
  }
  return stock
}

/** i일 뒤에 그 재료를 쓸 수 있는지. 오늘은 냉장고에 있으면 되고, 뒤 요일은 그때까지 기한이 남아 있어야 한다 */
function has(stock: Map<string, Stock>, name: string, i: number): boolean {
  const s = stock.get(name)
  return !!s && s.level > 0 && (s.days === null || s.days >= i || i === 0)
}

/** 앱은 남은 양을 0~5단계로만 알아서, 한 번 쓰면 한 단계 줄어든다고 가정한다 */
function consume(stock: Map<string, Stock>, names: string[]) {
  for (const n of names) {
    const s = stock.get(n)
    if (s && s.fresh) s.level -= 1
  }
}

/** 장을 봐서 생긴 재료: 한 번 사면 그 주에는 다시 사지 않아도 되는 것으로 본다 */
const buy = (stock: Map<string, Stock>, name: string) => stock.set(name, { level: 99, days: null, fresh: false })

export const needsOf = (r: Recipe) => [...new Set(r.ingredients.map((i) => normalize(i.name)).filter((n) => !STAPLES.has(n)))]
const menuOf = (r: Recipe) => r.baseId ?? r.id

/** 아침에 어울리는 요리 이름 (아침 칸에서 조금 더 권한다) */
const BREAKFAST = /계란|달걀|토스트|샌드위치|죽|주먹밥|국$|스크램블|오믈렛|시리얼|요거트/

function jitter(seed: string): number {
  let h = 7
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0
  return (h % 1000) / 1000
}

// ---------- 자동으로 짜기 ----------

export interface Candidate {
  recipe: Recipe
  missing: string[]
  score: number
  why?: string
}

interface RunArgs {
  existing: PlanSlot[]
  /** 내 식단에 맞는 레시피만 */
  recipes: Recipe[]
  fridge: FridgeItem[]
  ctx: PickContext
  dates: string[]
  meals: Meal[]
  /** fridge = 있는 재료로만, shop = 장 볼 것도 포함 */
  mode: 'fridge' | 'shop'
  /** 자동으로 넣었던 칸을 지우고 다시 짤지 */
  replan: boolean
  /** 이 칸의 후보만 알고 싶을 때 */
  target?: Pick<PlanSlot, 'date' | 'meal'>
}

function run({ existing, recipes, fridge, ctx, dates, meals, mode, replan, target }: RunArgs): { slots: PlanSlot[]; ranked: Candidate[] } {
  const now = ctx.now ?? Date.now()
  const range = new Set(dates)
  const kept = existing.filter((s) => !(replan && s.auto && !s.done && range.has(s.date) && daysFromToday(s.date, now) >= 0 && meals.includes(s.meal)))
  const byKey = new Map(kept.map((s) => [slotKey(s), s]))
  const byId = new Map(recipes.map((r) => [r.id, r]))
  const stock = stockOf(fridge, now)
  const past = pastOf(ctx.logs, ctx.lookup, now)
  const wishIds = new Set(ctx.wishes.map((w) => w.recipeId).filter(Boolean))
  const wishNames = new Set(ctx.wishes.map((w) => w.name))
  // 같은 요리는 한 주에 한 번
  const usedMenus = new Set(kept.filter((s) => range.has(s.date) && s.recipeId).map((s) => { const r = byId.get(s.recipeId!); return r ? menuOf(r) : s.recipeId! }))
  const typeAt = new Map<string, string>()
  const added: PlanSlot[] = []
  let prevType: string | undefined

  const rank = (date: string, meal: Meal, i: number): Candidate[] => {
    const yesterday = typeAt.get(`${addDays(date, -1)}|${meal}`)
    const weekday = ![0, 6].includes(new Date(keyToTime(date)).getDay())
    const out: Candidate[] = []
    for (const recipe of recipes) {
      const menu = menuOf(recipe)
      if (usedMenus.has(menu) || recipe.ingredients.length === 0) continue
      if (i <= 1 && past.recent.has(menu)) continue
      if (meal === 'breakfast' && recipe.minutes > 15) continue
      const needs = needsOf(recipe)
      const missing = needs.filter((n) => !has(stock, n, i))
      if (mode === 'fridge' ? missing.length > 0 : missing.length > 3) continue
      // 그날 기준으로 곧 기한이 끝나는 재료를 쓸수록 점수
      let rescue = 0
      let urgent: { name: string; days: number } | undefined
      for (const n of needs) {
        const s = stock.get(n)
        // 이미 기한이 지난 재료는 "먼저 먹어요"로 권하지 않는다 (홈 추천과 같은 기준)
        if (!s || s.days === null || s.days < 0 || missing.includes(n)) continue
        const left = s.days - i
        if (left > 3) continue
        rescue += (4 - left) * 3
        if (!urgent || s.days < urgent.days) urgent = { name: n, days: s.days }
      }
      const wish = wishIds.has(recipe.id) || wishNames.has(recipe.name)
      const score =
        rescue +
        (wish ? 6 : 0) +
        (past.count.size > 0 && !past.count.has(menu) ? 1 : 0) +
        (meal === 'dinner' && weekday && recipe.minutes <= 30 ? 2 : 0) +
        (meal === 'lunch' && recipe.minutes <= 20 ? 1 : 0) +
        (meal === 'breakfast' && BREAKFAST.test(recipe.name) ? 4 : 0) -
        (recipe.type === prevType ? 5 : 0) -
        (recipe.type === yesterday ? 3 : 0) -
        missing.length * 4 +
        (needs.length - missing.length) * 0.2 +
        jitter(`${recipe.id}|${date}|${meal}`) * 2
      const why = rescue > 0 && urgent ? `${urgent.name} ${dayLabel(urgent.days)} · 먼저 먹어요` : wish ? '해볼 요리' : undefined
      out.push({ recipe, missing, score, why })
    }
    return out.sort((a, b) => b.score - a.score)
  }

  const place = (slot: PlanSlot, recipe: Recipe, i: number) => {
    const needs = needsOf(recipe)
    for (const n of needs) if (!has(stock, n, i)) buy(stock, n)
    consume(stock, needs)
    usedMenus.add(menuOf(recipe))
    typeAt.set(slotKey(slot), recipe.type)
    prevType = recipe.type
  }

  for (const date of [...dates].sort()) {
    const i = daysFromToday(date, now)
    if (i < 0) continue
    for (const meal of MEALS) {
      const key = `${date}|${meal}`
      if (target && key === slotKey(target)) return { slots: existing, ranked: rank(date, meal, i) }
      const slot = byKey.get(key)
      if (slot) {
        const r = slot.kind === 'recipe' && !slot.done ? byId.get(slot.recipeId ?? '') : undefined
        if (r) place(slot, r, i)
        else prevType = undefined
        continue
      }
      if (target || !meals.includes(meal)) continue
      const best = rank(date, meal, i)[0]
      if (!best) continue
      const next: PlanSlot = { date, meal, kind: 'recipe', recipeId: best.recipe.id, auto: true, ...(best.why ? { why: best.why } : {}) }
      added.push(next)
      place(next, best.recipe, i)
    }
  }
  return { slots: sortSlots([...kept, ...added]), ranked: [] }
}

export type AutoArgs = Omit<RunArgs, 'replan' | 'target'>

/** 빈 칸과 자동으로 넣었던 칸을 규칙으로 채운 새 식단 (직접 고른 칸과 끝낸 칸은 그대로) */
export function autoPlan(args: AutoArgs): PlanSlot[] {
  return run({ ...args, replan: true }).slots
}

/** 한 칸을 직접 고를 때 보여 줄 추천 (그 칸 앞의 식단으로 재료가 줄어든 것까지 반영) */
export function suggestFor(target: Pick<PlanSlot, 'date' | 'meal'>, args: Omit<AutoArgs, 'dates' | 'meals' | 'mode'>, limit = 3): Candidate[] {
  const ctxNow = args.ctx.now ?? Date.now()
  const dates = weekOf(keyToTime(target.date)).filter((d) => daysFromToday(d, ctxNow) >= 0)
  return run({ ...args, dates, meals: MEALS, mode: 'shop', replan: false, target }).ranked.slice(0, limit)
}

// ---------- 식단에 필요한데 없는 재료 ----------

export interface Missing {
  name: string
  /** 처음 필요한 칸 */
  date: string
  meal: Meal
  recipe: string
}

/** 오늘부터의 식단을 차례로 따라가며, 그때 냉장고에 없을 재료를 겹치지 않게 모은다 */
export function missingFor(slots: PlanSlot[], recipes: Recipe[], fridge: FridgeItem[], now = Date.now()): Missing[] {
  const byId = new Map(recipes.map((r) => [r.id, r]))
  const stock = stockOf(fridge, now)
  const out: Missing[] = []
  for (const s of sortSlots(slots)) {
    const i = daysFromToday(s.date, now)
    if (i < 0 || s.kind !== 'recipe' || s.done) continue
    const r = byId.get(s.recipeId ?? '')
    if (!r) continue
    const needs = needsOf(r)
    for (const n of needs) {
      if (has(stock, n, i)) continue
      out.push({ name: n, date: s.date, meal: s.meal, recipe: r.name })
      buy(stock, n)
    }
    consume(stock, needs)
  }
  return out
}

// ---------- 칸 바꾸기 ----------

export function setSlot(slots: PlanSlot[], slot: PlanSlot): PlanSlot[] {
  return sortSlots([...slots.filter((s) => slotKey(s) !== slotKey(slot)), slot])
}

export function clearSlot(slots: PlanSlot[], at: Pick<PlanSlot, 'date' | 'meal'>): PlanSlot[] {
  return slots.filter((s) => slotKey(s) !== slotKey(at))
}

/** 두 칸의 내용을 서로 바꾼다 (한쪽이 비어 있으면 옮기기). 옮긴 칸은 직접 정한 것으로 친다 */
export function swapSlots(slots: PlanSlot[], a: Pick<PlanSlot, 'date' | 'meal'>, b: Pick<PlanSlot, 'date' | 'meal'>): PlanSlot[] {
  const sa = slots.find((s) => slotKey(s) === slotKey(a))
  const sb = slots.find((s) => slotKey(s) === slotKey(b))
  const rest = slots.filter((s) => slotKey(s) !== slotKey(a) && slotKey(s) !== slotKey(b))
  const moved: PlanSlot[] = []
  if (sa) moved.push({ ...sa, date: b.date, meal: b.meal, auto: false })
  if (sb) moved.push({ ...sb, date: a.date, meal: a.meal, auto: false })
  return sortSlots([...rest, ...moved])
}

/**
 * 요리를 끝냈을 때: 오늘 식단에 그 요리가 있으면 완료 표시,
 * 없으면 지금 끼니 칸이 비어 있을 때만 그 칸에 기록한다.
 */
export function markCooked(slots: PlanSlot[], recipe: Pick<Recipe, 'id' | 'baseId'>, now = Date.now()): PlanSlot[] {
  const today = dateKey(now)
  const ids = new Set([recipe.id, recipe.baseId, `my-${recipe.id}`].filter(Boolean))
  const hit = slots.find((s) => s.date === today && !s.done && s.recipeId && ids.has(s.recipeId))
  if (hit) return slots.map((s) => (s === hit ? { ...s, done: true } : s))
  const meal = mealAt(now)
  if (slots.some((s) => s.date === today && s.meal === meal)) return slots
  return sortSlots([...slots, { date: today, meal, kind: 'recipe', recipeId: recipe.id, done: true }])
}

/** 홈에 보여 줄 오늘 식단: 지금 끼니부터 아직 안 한 요리 (없으면 오늘 남은 것 중 첫 번째) */
export function todayNext(slots: PlanSlot[], now = Date.now()): PlanSlot | undefined {
  const today = dateKey(now)
  const open = sortSlots(slots).filter((s) => s.date === today && s.kind === 'recipe' && !s.done && s.recipeId)
  const from = MEALS.indexOf(mealAt(now))
  return open.find((s) => MEALS.indexOf(s.meal) >= from) ?? open[0]
}

/** 오래된 칸은 지운다 (두 달 넘은 것) */
export function prune(slots: PlanSlot[], now = Date.now()): PlanSlot[] {
  return slots.filter((s) => daysFromToday(s.date, now) > -60)
}
