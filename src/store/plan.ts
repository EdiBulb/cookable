import { useSyncExternalStore } from 'react'
import { IS_DEMO } from '../lib/demo'
import { MEALS, prune, sortSlots, type Meal, type PlanSlot } from '../lib/plan'

/** 이번 주 식단 (날짜별 칸 목록 + 어떤 끼니를 짤지). 이 기기에 저장, 구글 백업에 포함 */
const KEY = IS_DEMO ? 'cookable:plan:demo' : 'cookable:plan:v1'
const listeners = new Set<() => void>()

export interface PlanState {
  slots: PlanSlot[]
  /** 식단표에 보여 줄 끼니 (기본: 세 끼 모두) */
  meals: Meal[]
}

function read(): PlanState {
  try {
    const raw = localStorage.getItem(KEY)
    const p = raw ? (JSON.parse(raw) as Partial<PlanState>) : {}
    const meals = Array.isArray(p.meals) ? MEALS.filter((m) => p.meals!.includes(m)) : MEALS
    return { slots: Array.isArray(p.slots) ? prune(p.slots) : [], meals: meals.length > 0 ? meals : MEALS }
  } catch {
    return { slots: [], meals: MEALS }
  }
}

let state: PlanState = read()

function emit(next: PlanState) {
  state = next
  try {
    localStorage.setItem(KEY, JSON.stringify(next))
  } catch {
    // 저장이 막힌 환경이면 메모리에서만
  }
  listeners.forEach((l) => l())
}

export function getPlan(): PlanState {
  return state
}

export function setPlanSlots(slots: PlanSlot[]): void {
  emit({ ...state, slots: sortSlots(prune(slots)) })
}

export function setPlanMeals(meals: Meal[]): void {
  // 적어도 한 끼는 켜 둔다
  if (meals.length > 0) emit({ ...state, meals: MEALS.filter((m) => meals.includes(m)) })
}

function subscribe(l: () => void) {
  listeners.add(l)
  return () => listeners.delete(l)
}

export function usePlan(): PlanState {
  return useSyncExternalStore(subscribe, () => state, () => state)
}
