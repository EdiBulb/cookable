import { describe, expect, it } from 'vitest'
import type { CookLog } from '../types'
import { computeProgress, cookResult, gradeOf, gradeProgress, lookupFrom, masteryOf, nextMastery, type Lookup } from './progress'

const DAY = 864e5
const T0 = new Date(2026, 10, 2, 19, 0).getTime()
const log = (recipeId: string, day: number, extra: Partial<CookLog> = {}, hour = 0): CookLog => ({
  id: `${recipeId}-${day}-${hour}`,
  recipeId,
  name: recipeId,
  at: T0 + day * DAY + hour * 36e5,
  ...extra,
})
const none: Lookup = () => undefined

describe('computeProgress', () => {
  it('첫 요리: 기본 10 + 첫 메뉴 10 + 오늘 첫 요리 5', () => {
    const p = computeProgress([log('a', 0)], none)
    expect(p.xp).toBe(25)
    expect(p.gains.get('a-0-0')).toMatchObject({ base: 10, firstMenu: 10, firstToday: 5, total: 25, counted: true })
  })

  it('같은 메뉴를 다른 날 또 하면 첫 메뉴 점수는 없다', () => {
    const p = computeProgress([log('a', 0), log('a', 1)], none)
    expect(p.xp).toBe(25 + 15)
    expect(p.menus.get('a')).toBe(2)
  })

  it('같은 메뉴는 하루에 한 번만 반영', () => {
    const p = computeProgress([log('a', 0), log('a', 0, {}, 1)], none)
    expect(p.xp).toBe(25)
    expect(p.menus.get('a')).toBe(1)
    expect(p.gains.get('a-0-1')).toMatchObject({ counted: false, skipped: 'same-menu', total: 0 })
  })

  it('하루 세 끼까지만 반영', () => {
    const p = computeProgress([log('a', 0), log('b', 0, {}, 1), log('c', 0, {}, 2), log('d', 0, {}, 3)], none)
    expect(p.xp).toBe(25 + 20 + 20)
    expect(p.gains.get('d-0-3')?.skipped).toBe('daily-cap')
    expect(p.menus.has('d')).toBe(false)
  })

  it('보통 난이도 +5, 급한 재료는 개당 5(최대 15), 나만의 레시피 +3', () => {
    const p = computeProgress([log('a', 0, { difficulty: '보통', rescued: 5, custom: true })], none)
    expect(p.gains.get('a-0-0')).toMatchObject({ hard: 5, rescued: 15, custom: 3, total: 25 + 5 + 15 + 3 })
  })

  it('순서가 섞여 있어도 시간순으로 계산', () => {
    const p = computeProgress([log('a', 1), log('a', 0)], none)
    expect(p.gains.get('a-0-0')?.firstMenu).toBe(10)
    expect(p.gains.get('a-1-0')?.firstMenu).toBe(0)
  })

  it('나만의 레시피는 원래 레시피와 합산 (예전 기록은 레시피 목록에서 찾음)', () => {
    const lookup = lookupFrom([
      { id: 'kimchi', name: '김치찌개', type: '국·찌개', minutes: 20, difficulty: '보통', servings: 2, ingredients: [], steps: [] },
      { id: 'my-kimchi', name: '나만의 김치찌개', type: '국·찌개', minutes: 20, difficulty: '보통', servings: 2, ingredients: [], steps: [], custom: true, baseId: 'kimchi' },
    ])
    const p = computeProgress([log('kimchi', 0), log('my-kimchi', 1), log('my-gone', 2), log('gone', 3)], lookup)
    expect(p.menus.get('kimchi')).toBe(2)
    expect(p.gains.get('my-kimchi-1-0')).toMatchObject({ hard: 5, custom: 3, firstMenu: 0 })
    expect(p.menus.get('gone')).toBe(2)
  })
})

describe('등급과 숙련도', () => {
  it('등급 경계', () => {
    expect([0, 59, 60, 299, 300, 900, 2000, 4000, 99999].map(gradeOf)).toEqual([0, 0, 1, 1, 2, 3, 4, 5, 5])
    expect(gradeProgress(30)).toEqual({ grade: 0, ratio: 0.5, left: 30 })
    expect(gradeProgress(5000)).toEqual({ grade: 5, ratio: 1, left: 0 })
  })

  it('메뉴 숙련도: 1·3·5·10번', () => {
    expect([0, 1, 2, 3, 5, 9, 10, 30].map(masteryOf)).toEqual([0, 1, 1, 2, 3, 3, 4, 4])
    expect(nextMastery(1)).toEqual({ left: 2, label: '별 2개' })
    expect(nextMastery(7)).toEqual({ left: 3, label: '달인' })
    expect(nextMastery(10)).toBeNull()
  })
})

describe('cookResult', () => {
  it('세 번째 요리에서 별 2개가 된다', () => {
    const before = [log('a', 0), log('a', 1)]
    const r = cookResult(before, log('a', 2), none)
    expect(r).toMatchObject({ count: 3, masteryBefore: 1, masteryAfter: 2, xpBefore: 40, xpAfter: 55, gradeBefore: 0, gradeAfter: 0 })
  })

  it('60 XP를 넘으면 등급이 오른다', () => {
    const before = [log('a', 0), log('b', 1)]
    const r = cookResult(before, log('c', 2), none)
    expect(r).toMatchObject({ xpBefore: 50, xpAfter: 75, gradeBefore: 0, gradeAfter: 1 })
  })

  it('오늘 이미 한 메뉴면 반영되지 않는다', () => {
    const r = cookResult([log('a', 0)], log('a', 0, {}, 2), none)
    expect(r.gain).toMatchObject({ counted: false, skipped: 'same-menu' })
    expect(r).toMatchObject({ count: 1, xpBefore: 25, xpAfter: 25, masteryBefore: 1, masteryAfter: 1 })
  })
})
