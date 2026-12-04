import type { CookLog, Recipe } from '../types'
import { startOfDay } from './expiry'

/**
 * 요리 숙련도 (레벨업 1단계): 해먹은 요리 기록만으로 계산한다.
 * 따로 저장하는 값이 없어서 예전 기록도 그대로 반영되고, 기기를 옮겨도 기록만 있으면 같다.
 */

/** 요리사 등급: 한식 상차림이 점점 차려진다 */
export const GRADES = ['소반', '3첩 반상', '5첩 반상', '7첩 반상', '9첩 반상', '12첩 수라상'] as const
/** 각 등급이 시작되는 XP */
export const GRADE_XP = [0, 60, 300, 900, 2000, 4000] as const
/** 메뉴 숙련도: 1·3·5번 = 별 1~3개, 10번 = 달인 */
export const MASTERY_AT = [1, 3, 5, 10] as const
export const MASTERY_LABEL = ['별 1개', '별 2개', '별 3개', '달인'] as const

/** 하루에 숙련도가 오르는 끼니 수 (등급이 너무 빨리 끝나지 않게) */
const MEALS_PER_DAY = 3

export interface MenuInfo {
  menu: string
  difficulty?: Recipe['difficulty']
  custom?: boolean
}
export type Lookup = (recipeId: string) => MenuInfo | undefined

export interface Gain {
  base: number
  hard: number
  firstMenu: number
  firstToday: number
  rescued: number
  custom: number
  total: number
  /** 숙련도에 반영됐는지. 아니면 skipped에 이유 */
  counted: boolean
  skipped?: 'same-menu' | 'daily-cap'
}

export interface Progress {
  xp: number
  /** 메뉴별 숙련도에 반영된 횟수 */
  menus: Map<string, number>
  gains: Map<string, Gain>
}

const NO_GAIN = { base: 0, hard: 0, firstMenu: 0, firstToday: 0, rescued: 0, custom: 0, total: 0 }

/** 레시피 목록으로 기록의 빈칸(예전 기록)을 채우는 조회 함수 */
export function lookupFrom(recipes: Recipe[]): Lookup {
  const byId = new Map(recipes.map((r) => [r.id, r]))
  return (id) => {
    const r = byId.get(id)
    if (r) return { menu: r.baseId ?? r.id, difficulty: r.difficulty, custom: r.custom }
    // 지워진 나만의 레시피: "my-김치찌개id"는 원래 레시피로 합산
    return id.startsWith('my-') ? { menu: id.slice(3), custom: true } : undefined
  }
}

function infoOf(log: CookLog, lookup: Lookup): MenuInfo {
  const found = lookup(log.recipeId)
  return {
    menu: log.menu ?? found?.menu ?? log.recipeId,
    difficulty: log.difficulty ?? found?.difficulty,
    custom: log.custom ?? found?.custom,
  }
}

export function computeProgress(logs: CookLog[], lookup: Lookup): Progress {
  const menus = new Map<string, number>()
  const gains = new Map<string, Gain>()
  const days = new Map<number, Set<string>>()
  let xp = 0

  for (const log of [...logs].sort((a, b) => a.at - b.at)) {
    const info = infoOf(log, lookup)
    const day = startOfDay(log.at)
    const today = days.get(day) ?? new Set<string>()
    days.set(day, today)

    if (today.has(info.menu)) {
      gains.set(log.id, { ...NO_GAIN, counted: false, skipped: 'same-menu' })
      continue
    }
    if (today.size >= MEALS_PER_DAY) {
      gains.set(log.id, { ...NO_GAIN, counted: false, skipped: 'daily-cap' })
      continue
    }

    const before = menus.get(info.menu) ?? 0
    const gain = {
      base: 10,
      hard: info.difficulty === '보통' ? 5 : 0,
      firstMenu: before === 0 ? 10 : 0,
      firstToday: today.size === 0 ? 5 : 0,
      rescued: Math.min(15, 5 * (log.rescued ?? 0)),
      custom: info.custom ? 3 : 0,
    }
    const total = gain.base + gain.hard + gain.firstMenu + gain.firstToday + gain.rescued + gain.custom
    gains.set(log.id, { ...gain, total, counted: true })
    today.add(info.menu)
    menus.set(info.menu, before + 1)
    xp += total
  }
  return { xp, menus, gains }
}

/** 등급 번호 0~5 */
export function gradeOf(xp: number): number {
  let g = 0
  for (let i = 0; i < GRADE_XP.length; i++) if (xp >= GRADE_XP[i]) g = i
  return g
}

/** 지금 등급 안에서 얼마나 왔는지 0~1, 다음 등급까지 남은 XP (최고 등급이면 0) */
export function gradeProgress(xp: number): { grade: number; ratio: number; left: number } {
  const grade = gradeOf(xp)
  if (grade === GRADES.length - 1) return { grade, ratio: 1, left: 0 }
  const from = GRADE_XP[grade]
  const to = GRADE_XP[grade + 1]
  return { grade, ratio: (xp - from) / (to - from), left: to - xp }
}

/** 메뉴 숙련도 단계 0~4 (0 = 아직, 4 = 달인) */
export function masteryOf(count: number): number {
  return MASTERY_AT.filter((n) => count >= n).length
}

/** 다음 숙련도 단계까지 남은 횟수. 달인이면 null */
export function nextMastery(count: number): { left: number; label: string } | null {
  const stage = masteryOf(count)
  if (stage >= MASTERY_AT.length) return null
  return { left: MASTERY_AT[stage] - count, label: MASTERY_LABEL[stage] }
}

export interface CookResult {
  gain: Gain
  xpBefore: number
  xpAfter: number
  gradeBefore: number
  gradeAfter: number
  /** 이 메뉴가 숙련도에 반영된 횟수 */
  count: number
  masteryBefore: number
  masteryAfter: number
}

/** 방금 한 요리 하나가 무엇을 바꿨는지 (완료 화면용) */
export function cookResult(before: CookLog[], log: CookLog, lookup: Lookup): CookResult {
  const a = computeProgress(before, lookup)
  const b = computeProgress([...before, log], lookup)
  const menu = infoOf(log, lookup).menu
  const countBefore = a.menus.get(menu) ?? 0
  const count = b.menus.get(menu) ?? 0
  return {
    gain: b.gains.get(log.id) ?? { ...NO_GAIN, counted: false },
    xpBefore: a.xp,
    xpAfter: b.xp,
    gradeBefore: gradeOf(a.xp),
    gradeAfter: gradeOf(b.xp),
    count,
    masteryBefore: masteryOf(countBefore),
    masteryAfter: masteryOf(count),
  }
}
