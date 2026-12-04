import { describe, expect, it } from 'vitest'
import type { FridgeItem, Recipe, RecipeType } from '../types'
import type { PickContext } from './pick'
import { addDays, autoPlan, dateKey, dayName, daysFromToday, markCooked, mealAt, missingFor, setSlot, suggestFor, swapSlots, todayNext, weekOf, type PlanSlot } from './plan'

const DAY = 864e5
// 2026-12-07은 월요일
const MON = new Date(2026, 11, 7, 9, 0).getTime()
const week = weekOf(MON)

const recipe = (id: string, ingredients: string[], over: Partial<Recipe> = {}): Recipe => ({
  id,
  name: id,
  type: '반찬' as RecipeType,
  minutes: 20,
  difficulty: '쉬움',
  servings: 1,
  ingredients: ingredients.map((name) => ({ name, amount: '' })),
  steps: [],
  ...over,
})
const item = (name: string, over: Partial<FridgeItem> = {}): FridgeItem => ({
  id: name,
  name,
  category: 'veg',
  place: 'veg',
  level: 3,
  updatedAt: MON,
  addedAt: MON,
  // 기본은 넉넉히 남은 기한
  useBy: MON + 30 * DAY,
  ...over,
})
const ctx = (over: Partial<PickContext> = {}): PickContext => ({ logs: [], wishes: [], lookup: () => undefined, now: MON, ...over })

describe('날짜', () => {
  it('월요일부터 일요일까지', () => {
    expect(week).toEqual(['2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11', '2026-12-12', '2026-12-13'])
    expect(weekOf(new Date(2026, 11, 13, 23, 0).getTime())).toEqual(week)
    expect(week.map(dayName).join('')).toBe('월화수목금토일')
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
    expect(daysFromToday('2026-12-09', MON)).toBe(2)
    expect(dateKey(MON)).toBe('2026-12-07')
  })

  it('지금 끼니', () => {
    expect([7, 12, 19].map((h) => mealAt(new Date(2026, 11, 7, h).getTime()))).toEqual(['breakfast', 'lunch', 'dinner'])
  })
})

describe('autoPlan', () => {
  const recipes = [recipe('tofu', ['두부']), recipe('egg', ['계란']), recipe('potato', ['감자']), recipe('onion', ['양파'])]
  const fridge = [item('두부', { useBy: MON + DAY }), item('계란'), item('감자'), item('양파')]

  it('기한이 가까운 재료를 쓰는 요리가 앞 칸으로', () => {
    const plan = autoPlan({ existing: [], recipes, fridge, ctx: ctx(), dates: week, meals: ['dinner'], mode: 'fridge' })
    expect(plan[0]).toMatchObject({ date: '2026-12-07', meal: 'dinner', recipeId: 'tofu', auto: true, why: '두부 D-1 · 먼저 먹어요' })
  })

  it('이미 기한이 지난 재료는 먼저 먹으라고 권하지 않는다', () => {
    const rs = [recipe('old', ['숙주']), recipe('soon', ['두부'])]
    const plan = autoPlan({ existing: [], recipes: rs, fridge: [item('숙주', { useBy: MON - DAY }), item('두부', { useBy: MON + 2 * DAY })], ctx: ctx(), dates: week, meals: ['dinner'], mode: 'fridge' })
    expect(plan[0]).toMatchObject({ recipeId: 'soon', why: '두부 D-2 · 먼저 먹어요' })
    expect(plan.find((s) => s.recipeId === 'old')?.why).toBeUndefined()
  })

  it('아침 칸에는 아침에 어울리는 요리를 먼저', () => {
    const rs = [recipe('제육볶음', ['계란'], { minutes: 10 }), recipe('계란 토스트', ['계란'], { minutes: 10 })]
    const plan = autoPlan({ existing: [], recipes: rs, fridge: [item('계란', { level: 5 })], ctx: ctx(), dates: week.slice(0, 1), meals: ['breakfast'], mode: 'fridge' })
    expect(plan[0].recipeId).toBe('계란 토스트')
  })

  it('같은 요리는 한 주에 한 번, 있는 재료로만 짜면 못 채운 칸은 비워 둔다', () => {
    const plan = autoPlan({ existing: [], recipes, fridge, ctx: ctx(), dates: week, meals: ['dinner'], mode: 'fridge' })
    expect(plan).toHaveLength(4)
    expect(new Set(plan.map((s) => s.recipeId)).size).toBe(4)
  })

  it('기한이 지난 뒤 요일에는 그 재료를 쓰지 않는다', () => {
    const plan = autoPlan({ existing: [], recipes: [recipe('tofu', ['두부'])], fridge: [item('두부', { useBy: MON + DAY })], ctx: ctx(), dates: week.slice(3), meals: ['dinner'], mode: 'fridge' })
    expect(plan).toEqual([])
  })

  it('쓴 재료는 한 단계씩 줄어서, 다 쓰면 뒤 요일에는 없다', () => {
    const rs = [recipe('a', ['두부']), recipe('b', ['두부']), recipe('c', ['두부'])]
    const plan = autoPlan({ existing: [], recipes: rs, fridge: [item('두부', { level: 2 })], ctx: ctx(), dates: week, meals: ['dinner'], mode: 'fridge' })
    expect(plan).toHaveLength(2)
  })

  it('양념과 찬장 재료는 줄이지 않는다', () => {
    const rs = [recipe('a', ['간장']), recipe('b', ['간장']), recipe('c', ['간장'])]
    const plan = autoPlan({ existing: [], recipes: rs, fridge: [item('간장', { level: 1, category: 'sauce', place: 'pantry', useBy: undefined })], ctx: ctx(), dates: week, meals: ['dinner'], mode: 'fridge' })
    expect(plan).toHaveLength(3)
  })

  it('직접 고른 칸과 끝낸 칸은 그대로, 자동으로 넣었던 칸만 다시 짠다', () => {
    const manual: PlanSlot = { date: '2026-12-07', meal: 'dinner', kind: 'out' }
    const oldAuto: PlanSlot = { date: '2026-12-08', meal: 'dinner', kind: 'recipe', recipeId: 'onion', auto: true }
    const plan = autoPlan({ existing: [manual, oldAuto], recipes, fridge, ctx: ctx(), dates: week, meals: ['dinner'], mode: 'fridge' })
    expect(plan[0]).toEqual(manual)
    expect(plan.find((s) => s.date === '2026-12-08')?.recipeId).toBe('tofu')
    expect(plan.filter((s) => s.recipeId === 'onion')).toHaveLength(1)
  })

  it('장 볼 것도 포함하면 없는 재료가 있어도 채운다', () => {
    const rs = [...recipes, recipe('x', ['가지']), recipe('y', ['피망']), recipe('z', ['애호박'])]
    const plan = autoPlan({ existing: [], recipes: rs, fridge, ctx: ctx(), dates: week, meals: ['dinner'], mode: 'shop' })
    expect(plan).toHaveLength(7)
    // 있는 재료로 되는 요리를 먼저 쓴다
    expect(plan.slice(0, 4).map((s) => s.recipeId).sort()).toEqual(['egg', 'onion', 'potato', 'tofu'])
  })

  it('아침에는 15분 이하 요리만, 지난 날은 채우지 않는다', () => {
    const rs = [recipe('slow', ['계란'], { minutes: 30 }), recipe('fast', ['계란'], { minutes: 10 })]
    const wed = MON + 2 * DAY
    const plan = autoPlan({ existing: [], recipes: rs, fridge: [item('계란', { level: 5 })], ctx: ctx({ now: wed }), dates: week, meals: ['breakfast'], mode: 'fridge' })
    expect(plan.map((s) => [s.date, s.recipeId])).toEqual([['2026-12-09', 'fast']])
  })

  it('세 끼를 다 켜면 하루에 세 칸씩', () => {
    const rs = Array.from({ length: 30 }, (_, i) => recipe(`r${i}`, ['계란'], { minutes: 10 }))
    const plan = autoPlan({ existing: [], recipes: rs, fridge: [item('계란', { category: 'sauce' })], ctx: ctx(), dates: week, meals: ['breakfast', 'lunch', 'dinner'], mode: 'fridge' })
    expect(plan).toHaveLength(21)
  })
})

describe('missingFor', () => {
  it('없는 재료를 겹치지 않게, 처음 필요한 칸과 함께', () => {
    const recipes = [recipe('jisam', ['가지', '피망']), recipe('gaji', ['가지', '계란'])]
    const slots: PlanSlot[] = [
      { date: '2026-12-11', meal: 'dinner', kind: 'recipe', recipeId: 'jisam' },
      { date: '2026-12-12', meal: 'dinner', kind: 'recipe', recipeId: 'gaji' },
    ]
    expect(missingFor(slots, recipes, [item('계란')], MON)).toEqual([
      { name: '가지', date: '2026-12-11', meal: 'dinner', recipe: 'jisam' },
      { name: '피망', date: '2026-12-11', meal: 'dinner', recipe: 'jisam' },
    ])
  })

  it('앞 요일에 다 쓰는 재료는 뒤 요일에 사야 하는 재료로 나온다', () => {
    const recipes = [recipe('a', ['두부']), recipe('b', ['두부'])]
    const slots: PlanSlot[] = [
      { date: '2026-12-07', meal: 'dinner', kind: 'recipe', recipeId: 'a' },
      { date: '2026-12-13', meal: 'dinner', kind: 'recipe', recipeId: 'b' },
    ]
    expect(missingFor(slots, recipes, [item('두부', { level: 1 })], MON)).toEqual([{ name: '두부', date: '2026-12-13', meal: 'dinner', recipe: 'b' }])
  })

  it('한 번 사는 재료는 그 주에 여러 번 써도 한 줄만', () => {
    const recipes = ['a', 'b', 'c', 'd', 'e'].map((id) => recipe(id, ['계란']))
    const slots: PlanSlot[] = recipes.map((r, i) => ({ date: week[i], meal: 'dinner', kind: 'recipe', recipeId: r.id }))
    expect(missingFor(slots, recipes, [], MON).map((m) => m.name)).toEqual(['계란'])
  })

  it('끝낸 칸, 지난 칸, 외식 칸은 세지 않는다', () => {
    const recipes = [recipe('a', ['가지'])]
    const slots: PlanSlot[] = [
      { date: '2026-12-06', meal: 'dinner', kind: 'recipe', recipeId: 'a' },
      { date: '2026-12-07', meal: 'dinner', kind: 'recipe', recipeId: 'a', done: true },
      { date: '2026-12-08', meal: 'dinner', kind: 'out' },
    ]
    expect(missingFor(slots, recipes, [], MON)).toEqual([])
  })
})

describe('칸 바꾸기', () => {
  const a: PlanSlot = { date: '2026-12-07', meal: 'dinner', kind: 'recipe', recipeId: 'a', auto: true }
  const b: PlanSlot = { date: '2026-12-09', meal: 'dinner', kind: 'out' }

  it('두 칸을 서로 바꾸고, 빈 칸으로는 옮긴다', () => {
    expect(swapSlots([a, b], a, b)).toEqual([
      { date: '2026-12-07', meal: 'dinner', kind: 'out', auto: false },
      { date: '2026-12-09', meal: 'dinner', kind: 'recipe', recipeId: 'a', auto: false },
    ])
    expect(swapSlots([a], a, { date: '2026-12-10', meal: 'dinner' })).toEqual([{ ...a, date: '2026-12-10', auto: false }])
  })

  it('같은 칸에 넣으면 바뀐다', () => {
    expect(setSlot([a], { ...a, recipeId: 'z', auto: false })).toEqual([{ ...a, recipeId: 'z', auto: false }])
  })

  it('요리를 끝내면 오늘 그 칸이 완료된다 (나만의 레시피로 해도)', () => {
    expect(markCooked([a], { id: 'a' }, MON)[0].done).toBe(true)
    expect(markCooked([a], { id: 'my-a', baseId: 'a' }, MON)[0].done).toBe(true)
  })

  it('식단에 없던 요리는 지금 끼니 칸이 비어 있을 때만 기록', () => {
    const noon = new Date(2026, 11, 7, 12, 30).getTime()
    expect(markCooked([a], { id: 'z' }, noon)).toContainEqual({ date: '2026-12-07', meal: 'lunch', kind: 'recipe', recipeId: 'z', done: true })
    const evening = new Date(2026, 11, 7, 19, 0).getTime()
    expect(markCooked([a], { id: 'z' }, evening)).toEqual([a])
  })

  it('홈에는 지금 끼니부터 아직 안 한 요리', () => {
    const slots: PlanSlot[] = [
      { date: '2026-12-07', meal: 'breakfast', kind: 'recipe', recipeId: 'm' },
      { date: '2026-12-07', meal: 'dinner', kind: 'recipe', recipeId: 'd' },
      { date: '2026-12-08', meal: 'dinner', kind: 'recipe', recipeId: 'x' },
    ]
    expect(todayNext(slots, new Date(2026, 11, 7, 18, 0).getTime())?.recipeId).toBe('d')
    expect(todayNext(slots, MON)?.recipeId).toBe('m')
    expect(todayNext([{ ...slots[0], done: true }], MON)).toBeUndefined()
  })
})

describe('suggestFor', () => {
  it('그 칸 앞의 식단으로 줄어든 재료까지 반영하고, 이미 넣은 요리는 빼고 추천', () => {
    const recipes = [recipe('a', ['두부']), recipe('b', ['두부']), recipe('c', ['계란'])]
    const existing: PlanSlot[] = [{ date: '2026-12-07', meal: 'dinner', kind: 'recipe', recipeId: 'a' }]
    const got = suggestFor({ date: '2026-12-08', meal: 'dinner' }, { existing, recipes, fridge: [item('두부', { level: 1 }), item('계란')], ctx: ctx() })
    expect(got.map((c) => [c.recipe.id, c.missing])).toEqual([
      ['c', []],
      ['b', ['두부']],
    ])
  })
})
