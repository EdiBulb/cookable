import type { MyRecipe, Recipe, RecipeOverride } from '../types'

/** 기본 레시피 + 나만의 고친 내용 → 실제로 쓸 레시피 */
export function applyOverride(base: Recipe, ov?: RecipeOverride): Recipe {
  if (!ov) return base
  const removed = new Set(ov.remove)
  const kept = base.ingredients.filter((i) => !removed.has(i.name))
  const existing = new Set(kept.map((i) => i.name))
  const added = ov.add.filter((a) => a.name.trim() && !existing.has(a.name))
  return {
    ...base,
    name: ov.name?.trim() || base.name,
    ingredients: [...kept, ...added],
    baseName: base.name,
    custom: true,
    note: ov.note,
  }
}

/** 고친 게 하나도 없으면 저장할 필요 없음 */
export function isEmptyOverride(ov: RecipeOverride, base: Recipe): boolean {
  return (
    ov.remove.length === 0 &&
    ov.add.length === 0 &&
    !ov.note?.trim() &&
    (!ov.name?.trim() || ov.name.trim() === base.name)
  )
}

export function defaultCustomName(base: Recipe): string {
  return `나만의 ${base.name}`
}

export function isUrl(s: string | undefined): boolean {
  return Boolean(s && /^https?:\/\/\S+$/i.test(s.trim()))
}

/** 직접 만든 레시피 → 앱에서 쓰는 레시피 (재료 이름은 정리하고 빈 줄은 뺀다) */
export function myToRecipe(my: MyRecipe): Recipe {
  const seen = new Set<string>()
  const ingredients = my.ingredients
    .map((i) => ({ name: i.name.trim(), amount: i.amount.trim() }))
    .filter((i) => i.name && !seen.has(i.name) && seen.add(i.name))
  return {
    id: my.id,
    name: my.name.trim() || '이름 없는 레시피',
    type: my.type,
    minutes: my.minutes > 0 ? my.minutes : 15,
    difficulty: '쉬움',
    servings: my.servings > 0 ? my.servings : 1,
    ingredients,
    steps: my.steps.map((s) => s.trim()).filter(Boolean),
    custom: true,
    created: true,
    note: my.note,
  }
}

/** 만드는 법 입력칸(한 줄에 한 단계) → 단계 목록. 앞의 "1." "2)" 번호는 떼어 낸다 */
export function parseSteps(text: string): string[] {
  return text
    .split('\n')
    .map((l) => l.replace(/^\s*\d+\s*[.)]\s*/, '').trim())
    .filter(Boolean)
}
