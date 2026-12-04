import type { CatalogItem } from '../types'
import { searchCatalog } from '../data/catalog'
import { normalize } from './recommend'

const squash = (s: string) => s.replace(/\s+/g, '')

/** 적은 이름이 재료 목록에 있으면 그 이름 (띄어쓰기·별칭 무시: "달걀" → "계란") */
export function catalogMatch(raw: string): string | undefined {
  const name = raw.trim()
  if (!name) return undefined
  const found = searchCatalog(name, 6, normalize)
  // 목록에 똑같은 이름이 있으면 그걸 먼저 (즉석밥은 쌀이 아니라 즉석밥), 없으면 별칭 (달걀 → 계란)
  return (found.find((c) => squash(c.name) === squash(name)) ?? found.find((c) => c.name === normalize(name)))?.name
}

export interface MultiToken {
  /** 사용자가 적은 그대로 */
  raw: string
  /** 담길 이름 (목록에 있으면 목록 이름, 없으면 적은 그대로) */
  name: string
  inCatalog: boolean
}

/** "양파, 대파, 두부" → 세 개. 쉼표가 없으면 빈 배열 (한 개는 평소 자동완성으로) */
export function parseMulti(draft: string): MultiToken[] {
  if (!/[,，、]/.test(draft)) return []
  const seen = new Set<string>()
  const out: MultiToken[] = []
  for (const part of draft.split(/[,，、]/)) {
    const raw = part.trim()
    if (!raw) continue
    const match = catalogMatch(raw)
    const name = match ?? raw
    if (seen.has(name)) continue
    seen.add(name)
    out.push({ raw, name, inCatalog: Boolean(match) })
  }
  return out
}

/** 자주 산 기록: 이름 → 횟수와 마지막 시각 */
export type BuyFreq = Record<string, { n: number; at: number }>

export function bump(freq: BuyFreq, names: string[], now = Date.now()): BuyFreq {
  const next = { ...freq }
  for (const name of names) next[name] = { n: (next[name]?.n ?? 0) + 1, at: now }
  return next
}

/** 자주 산 순(같으면 최근 순), 이미 장바구니에 있는 건 빼고 */
export function topFrequent(freq: BuyFreq, exclude: Set<string>, limit = 8): string[] {
  return Object.entries(freq)
    .filter(([name]) => !exclude.has(name))
    .sort((a, b) => b[1].n - a[1].n || b[1].at - a[1].at)
    .slice(0, limit)
    .map(([name]) => name)
}

/** 기록이 없을 때 보여 줄 기본 장보기 재료 */
export const STARTER_BUYS = ['계란', '우유', '대파', '양파', '두부', '라면', '김', '식빵']

/** 종류를 고르면 기본으로 두는 칸 */
export const PLACE_OF: Record<CatalogItem['category'], CatalogItem['place']> = {
  protein: 'main',
  veg: 'veg',
  fruit: 'fruit',
  sauce: 'pantry',
  grain: 'pantry',
  drink: 'door',
  frozen: 'freezer',
}

/** 재료 목록에 없는 이름의 종류·보관 칸 짐작 (끝말로) */
export function guessPlace(name: string): { category: CatalogItem['category']; place: CatalogItem['place'] } {
  const n = name.replace(/\s/g, '')
  const as = (category: CatalogItem['category']) => ({ category, place: PLACE_OF[category] })
  if (/^냉동/.test(n)) return as('frozen')
  if (/(액|액젓|소스|간장|장|청|가루|기름|오일|식초|즙|시럽|드레싱|육수|스톡)$/.test(n)) return as('sauce')
  if (/(면|국수|쌀|떡|파스타|시리얼|오트밀)$/.test(n)) return as('grain')
  if (/(필렛|스테이크|등심|안심|채끝|갈비|목살|삼겹살|고기|살|닭|오리|양고기|소시지|베이컨|햄|새우|연어|고등어|생선|회|조개|오징어|문어|계란|달걀)$/.test(n)) return as('protein')
  if (/(우유|두유|주스|요거트|요구르트|치즈|버터|음료|맥주|와인|콜라|사이다|커피|탄산수)$/.test(n)) return as('drink')
  if (/(사과|딸기|포도|귤|오렌지|바나나|키위|망고|수박|참외|복숭아|블루베리|체리|레몬|라임|아보카도)$/.test(n)) return as('fruit')
  return { category: 'veg', place: 'main' }
}

/** 먹는 게 아닌 것 같은 이름 (처음 물어볼 때 "안 넣기"를 기본으로) */
const NOT_FOOD = /(휴지|티슈|세제|샴푸|린스|컨디셔너|바디워시|치약|칫솔|비누|비타민|영양제|유산균|오메가|약|밴드|건전지|봉투|봉지|랩|호일|수세미|행주|마스크|면도기|생리대|기저귀|로션|선크림|화장지|키친타월|종이컵|빨대|장갑)/

export function looksLikeFood(name: string): boolean {
  return !NOT_FOOD.test(name.replace(/\s/g, ''))
}

/** 목록에 없는 재료의 "보통" 보관 일수 짐작. null = 오래가서 날짜를 세지 않음 */
export function shelfGuess(category: CatalogItem['category'], place: CatalogItem['place']): number | null {
  if (place === 'freezer') return 60
  if (place === 'pantry') return null
  return { protein: 3, veg: 7, fruit: 7, drink: 10, sauce: 30, grain: 30, frozen: 60 }[category]
}

/** 장을 본 것 중 재료 목록에도 내 주방에도 없는 이름 (주방에 넣을지 물어볼 것) */
export function unknownBought(bought: string[], isKnown: (name: string) => boolean): string[] {
  return [...new Set(bought)].filter((n) => !isKnown(n))
}

/** 목록에 없는 이름을 주방에 넣을지, 넣는다면 어디에 (지난번에 고른 것을 기억) */
export interface KeepChoice {
  keep: boolean
  category: CatalogItem['category']
  place: CatalogItem['place']
}

/** 처음 보는 이름의 기본값: 지난번 선택 → 레시피에 쓰이는 이름이면 넣기 → 먹는 것 같으면 넣기 */
export function defaultChoice(name: string, remembered: KeepChoice | undefined, usedInRecipes: Set<string>): KeepChoice {
  if (remembered) return remembered
  return { keep: usedInRecipes.has(normalize(name)) || looksLikeFood(name), ...guessPlace(name) }
}
