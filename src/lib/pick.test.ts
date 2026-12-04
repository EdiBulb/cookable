import { describe, expect, it } from 'vitest'
import type { CookLog, Recipe, RecipeType } from '../types'
import type { Match } from './recommend'
import { altsFor, cookAgain, demoteRecent, rankPicks, type PickContext } from './pick'

const DAY = 864e5
// 일요일 낮 (평일 저녁 가산 없음)
const SUNDAY = new Date(2026, 10, 1, 12, 0).getTime()
// 수요일 저녁
const WED_EVENING = new Date(2026, 10, 4, 18, 30).getTime()

const recipe = (id: string, over: Partial<Recipe> = {}): Recipe => ({
  id,
  name: id,
  type: '반찬' as RecipeType,
  minutes: 20,
  difficulty: '쉬움',
  servings: 1,
  ingredients: [],
  steps: [],
  ...over,
})
const match = (id: string, over: Partial<Recipe> = {}, uses?: Match['uses']): Match => ({
  recipe: recipe(id, over),
  needed: ['a', 'b'],
  missing: [],
  ...(uses ? { uses } : {}),
})
const log = (recipeId: string, daysAgo: number, now: number): CookLog => ({ id: `${recipeId}-${daysAgo}`, recipeId, name: recipeId, at: now - daysAgo * DAY })
const ctx = (now: number, over: Partial<PickContext> = {}): PickContext => ({ logs: [], wishes: [], lookup: () => undefined, now, ...over })

describe('rankPicks', () => {
  it('급한 재료를 쓰는 요리가 맨 앞, 이유에 재료와 날짜', () => {
    const ranked = rankPicks([match('a'), match('b', {}, [{ name: '두부', days: 1 }]), match('c')], ctx(SUNDAY))
    expect(ranked[0].match.recipe.id).toBe('b')
    expect(ranked[0]).toMatchObject({ kind: 'rescue', reason: '두부 D-1 · 먼저 먹어요' })
  })

  it('해볼 요리에 담아 둔 요리를 앞으로', () => {
    const ranked = rankPicks([match('a'), match('b'), match('c')], ctx(SUNDAY, { wishes: [{ recipeId: 'c', name: 'c' }] }))
    expect(ranked[0]).toMatchObject({ kind: 'wish', reason: '해볼 요리에 담아 둔 요리' })
    expect(ranked[0].match.recipe.id).toBe('c')
  })

  it('3일 안에 해먹은 요리는 급한 재료를 써도 뒤로', () => {
    const ranked = rankPicks(
      [match('a', {}, [{ name: '두부', days: 2 }]), match('b')],
      ctx(SUNDAY, { logs: [log('a', 1, SUNDAY)] }),
    )
    expect(ranked[0].match.recipe.id).toBe('b')
  })

  it('나만의 레시피를 해먹었으면 원래 레시피도 최근에 먹은 것으로 친다', () => {
    const lookup = (id: string) => (id === 'my-a' ? { menu: 'a' } : undefined)
    const ranked = rankPicks([match('a', {}, [{ name: '두부', days: 0 }]), match('b')], ctx(SUNDAY, { logs: [log('my-a', 0, SUNDAY)], lookup }))
    expect(ranked[0].match.recipe.id).toBe('b')
  })

  it('평일 저녁에는 20분 이하 요리에 가산', () => {
    const list = [match('slow', { minutes: 40 }), match('fast', { minutes: 10 })]
    expect(rankPicks(list, ctx(WED_EVENING))[0]).toMatchObject({ kind: 'quick', reason: '10분이면 끝나요' })
    expect(rankPicks(list, ctx(SUNDAY)).every((s) => s.kind === 'default')).toBe(true)
  })

  it('기록이 있으면 안 해 본 요리를 살짝 권하고, 기록이 없으면 그 이유는 쓰지 않는다', () => {
    const list = [match('a'), match('b')]
    const withHistory = rankPicks(list, ctx(SUNDAY, { logs: [log('a', 10, SUNDAY)] }))
    expect(withHistory.find((s) => s.match.recipe.id === 'b')?.kind).toBe('new')
    expect(rankPicks(list, ctx(SUNDAY)).some((s) => s.kind === 'new')).toBe(false)
  })

  it('같은 날에는 같은 순서', () => {
    const list = ['a', 'b', 'c', 'd', 'e'].map((id) => match(id))
    const ids = (now: number) => rankPicks(list, ctx(now)).map((s) => s.match.recipe.id).join()
    expect(ids(SUNDAY)).toBe(ids(SUNDAY + 3600e3))
  })
})

describe('altsFor', () => {
  it('더 빠른 요리와 종류가 다른 요리를 이름표와 함께', () => {
    const ranked = rankPicks(
      [
        match('main', { minutes: 30, type: '국·찌개' }, [{ name: '두부', days: 0 }]),
        match('quick', { minutes: 10, type: '국·찌개' }),
        match('rice', { minutes: 30, type: '밥·덮밥' }),
        match('other', { minutes: 30, type: '국·찌개' }),
      ],
      ctx(SUNDAY),
    )
    const alts = altsFor(ranked[0], ranked, ctx(SUNDAY))
    expect(alts.map((a) => [a.label, a.match.recipe.id])).toEqual([
      ['더 빨리', 'quick'],
      ['밥·덮밥', 'rice'],
    ])
  })

  it('추천이 해 본 요리면 안 해 본 요리를 하나 붙인다', () => {
    const c = ctx(SUNDAY, { logs: [log('main', 10, SUNDAY), log('known', 12, SUNDAY)] })
    const ranked = rankPicks([match('main', {}, [{ name: '두부', days: 0 }]), match('known'), match('fresh')], c)
    expect(altsFor(ranked[0], ranked, c)[0]).toMatchObject({ label: '안 해 본 요리' })
    expect(altsFor(ranked[0], ranked, c)[0].match.recipe.id).toBe('fresh')
  })

  it('후보가 없으면 빈 배열, 추천과 겹치지 않는다', () => {
    const ranked = rankPicks([match('only')], ctx(SUNDAY))
    expect(altsFor(ranked[0], ranked, ctx(SUNDAY))).toEqual([])
    const two = rankPicks([match('a'), match('b')], ctx(SUNDAY))
    const alts = altsFor(two[0], two, ctx(SUNDAY))
    expect(alts).toHaveLength(1)
    expect(alts[0].match.recipe.id).not.toBe(two[0].match.recipe.id)
  })
})

describe('cookAgain / demoteRecent', () => {
  it('두 번 이상 해먹었고 최근엔 안 먹은 요리만, 자주 한 순', () => {
    const c = ctx(SUNDAY, {
      logs: [log('a', 10, SUNDAY), log('a', 20, SUNDAY), log('b', 9, SUNDAY), log('b', 15, SUNDAY), log('b', 30, SUNDAY), log('c', 5, SUNDAY), log('d', 1, SUNDAY), log('d', 8, SUNDAY)],
    })
    const list = ['a', 'b', 'c', 'd'].map((id) => match(id))
    expect(cookAgain(list, c, new Set()).map((m) => m.recipe.id)).toEqual(['b', 'a'])
    expect(cookAgain(list, c, new Set(['b'])).map((m) => m.recipe.id)).toEqual(['a'])
  })

  it('최근에 해먹은 요리는 목록 뒤로, 나머지 순서는 그대로', () => {
    const c = ctx(SUNDAY, { logs: [log('a', 0, SUNDAY), log('c', 5, SUNDAY)] })
    expect(demoteRecent(['a', 'b', 'c'].map((id) => match(id)), c).map((m) => m.recipe.id)).toEqual(['b', 'c', 'a'])
  })
})
