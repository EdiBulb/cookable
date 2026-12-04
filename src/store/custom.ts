import { useSyncExternalStore } from 'react'
import type { MyRecipe, Recipe, RecipeOverride } from '../types'
import { RECIPES, findRecipe } from '../data/recipes'
import { applyOverride, myToRecipe } from '../lib/custom'
import { DEMO_FRESH, IS_DEMO } from '../lib/demo'

/**
 * 나만의 레시피 (이 기기에 저장, 체험 모드는 따로).
 * 기본 레시피는 그대로 두고, "나만의 ○○"를 별도 레시피로 하나 더 만든다.
 * 저장은 기본 레시피와 다른 부분만 → 기본 레시피를 고쳐도 같이 반영.
 */
const KEY = IS_DEMO ? 'cookable:custom:demo' : 'cookable:custom:v1'
const listeners = new Set<() => void>()

type Overrides = Record<string, RecipeOverride>

/** 나만의 레시피의 id: 원래 레시피 id 앞에 my- */
export const customId = (baseId: string) => `my-${baseId}`

const DEMO_OVERRIDES: Overrides = {
  'tuna-kimchi-jjigae': {
    baseId: 'tuna-kimchi-jjigae',
    name: '나만의 참치김치찌개',
    remove: ['두부'],
    add: [
      { name: '햄', amount: '1/3캔' },
      { name: '라면', amount: '면만 1개' },
    ],
    note: 'https://www.youtube.com/results?search_query=참치김치찌개',
    updatedAt: Date.now() - 3 * 864e5,
  },
  'egg-fried-rice': {
    baseId: 'egg-fried-rice',
    name: '마요 계란볶음밥',
    remove: [],
    add: [{ name: '마요네즈', amount: '1큰술' }],
    note: '마지막에 마요네즈 한 바퀴, 불 끄고 섞기',
    updatedAt: Date.now() - 6 * 864e5,
  },
}

function read(): Overrides {
  try {
    const raw = localStorage.getItem(KEY)
    if (IS_DEMO && (DEMO_FRESH || !raw)) return DEMO_OVERRIDES
    const parsed = raw ? (JSON.parse(raw) as Overrides) : {}
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
  }
}

/** 처음부터 직접 만든 레시피 (원래 레시피 없음) */
const MINE_KEY = IS_DEMO ? 'cookable:mine:demo' : 'cookable:mine:v1'

const DEMO_MINE: MyRecipe[] = [
  {
    id: 'mine-demo-1',
    name: '자취방 김치 볶음 우동',
    type: '면',
    minutes: 15,
    servings: 1,
    ingredients: [
      { name: '우동면', amount: '1봉' },
      { name: '김치', amount: '한 줌' },
      { name: '대파', amount: '1/3대' },
      { name: '참치액', amount: '1큰술' },
    ],
    steps: ['우동면은 뜨거운 물에 30초 데쳐 풀어요.', '팬에 대파와 김치를 볶다가 우동면을 넣어요.', '참치액 한 숟가락으로 간을 맞춰요.'],
    note: '참치액이 핵심',
    createdAt: Date.now() - 2 * 864e5,
    updatedAt: Date.now() - 2 * 864e5,
  },
]

function readMine(): MyRecipe[] {
  try {
    const raw = localStorage.getItem(MINE_KEY)
    if (IS_DEMO && (DEMO_FRESH || !raw)) return DEMO_MINE
    const parsed = raw ? (JSON.parse(raw) as MyRecipe[]) : []
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

let current: Overrides = read()
let mine: MyRecipe[] = readMine()
let recipes: Recipe[] = compute()

function compute(): Recipe[] {
  const customs = Object.values(current)
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .flatMap((ov) => {
      const base = findRecipe(ov.baseId)
      if (!base) return []
      return [{ ...applyOverride(base, ov), id: customId(base.id), baseId: base.id }]
    })
  const created = [...mine].sort((a, b) => b.updatedAt - a.updatedAt).map(myToRecipe)
  return [...created, ...customs, ...RECIPES]
}

function emit(next: Overrides) {
  current = next
  recipes = compute()
  try {
    localStorage.setItem(KEY, JSON.stringify(next))
  } catch {
    // 저장이 막힌 환경이면 메모리에서만
  }
  listeners.forEach((l) => l())
}

function emitMine(next: MyRecipe[]) {
  mine = next
  recipes = compute()
  try {
    localStorage.setItem(MINE_KEY, JSON.stringify(next))
  } catch {
    // 저장이 막힌 환경이면 메모리에서만
  }
  listeners.forEach((l) => l())
}

if (IS_DEMO && DEMO_FRESH) {
  emit(current)
  emitMine(mine)
}

/** 직접 만든 레시피 저장 (같은 id면 고치기) */
export function saveMyRecipe(r: MyRecipe): void {
  emitMine(mine.some((m) => m.id === r.id) ? mine.map((m) => (m.id === r.id ? r : m)) : [r, ...mine])
}

export function removeMyRecipe(id: string): void {
  emitMine(mine.filter((m) => m.id !== id))
}

export function getMyRecipe(id: string): MyRecipe | undefined {
  return mine.find((m) => m.id === id)
}

export const newMyRecipeId = () => `mine-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`

export function saveOverride(ov: RecipeOverride): void {
  emit({ ...current, [ov.baseId]: ov })
}

export function removeOverride(baseId: string): void {
  const next = { ...current }
  delete next[baseId]
  emit(next)
}

function subscribe(l: () => void) {
  listeners.add(l)
  return () => listeners.delete(l)
}

/** 기본 레시피 + 나만의 레시피 전체 (추천·검색·상세에 이걸 쓴다) */
export function useRecipes(): Recipe[] {
  return useSyncExternalStore(subscribe, () => recipes, () => recipes)
}

export function useOverrides(): Overrides {
  return useSyncExternalStore(subscribe, () => current, () => current)
}
