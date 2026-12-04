import { describe, expect, it } from 'vitest'
import { bump, catalogMatch, defaultChoice, guessPlace, looksLikeFood, parseMulti, shelfGuess, topFrequent, unknownBought } from './cartInput'

describe('장바구니 직접 추가', () => {
  it('목록 이름으로 맞춘다 (띄어쓰기·별칭)', () => {
    expect(catalogMatch('양파')).toBe('양파')
    expect(catalogMatch('달걀')).toBe('계란')
    expect(catalogMatch('휴지')).toBeUndefined()
    expect(catalogMatch('즉석밥')).toBe('즉석밥')
  })

  it('쉼표가 없으면 여러 개 모드가 아니다', () => {
    expect(parseMulti('양파')).toEqual([])
  })

  it('쉼표로 나누고, 목록에 없는 건 적은 그대로, 중복은 하나로', () => {
    const t = parseMulti('양파, 달걀 ,휴지,, 양파')
    expect(t.map((x) => x.name)).toEqual(['양파', '계란', '휴지'])
    expect(t.find((x) => x.name === '계란')?.raw).toBe('달걀')
    expect(t.find((x) => x.name === '휴지')?.inCatalog).toBe(false)
    expect(parseMulti('대파，두부').map((x) => x.name)).toEqual(['대파', '두부'])
  })

  it('자주 산 순, 같으면 최근 순, 장바구니에 있는 건 빼고', () => {
    let f = bump({}, ['계란', '우유'], 100)
    f = bump(f, ['계란'], 200)
    f = bump(f, ['두부'], 300)
    expect(topFrequent(f, new Set())).toEqual(['계란', '두부', '우유'])
    expect(topFrequent(f, new Set(['계란']), 1)).toEqual(['두부'])
  })
})

describe('장보기 끝낼 때 목록에 없는 재료', () => {
  it('목록에도 주방에도 없는 이름만 물어본다', () => {
    expect(unknownBought(['스카치필렛', '휴지', '두부', '스카치필렛'], (n) => n === '두부')).toEqual(['스카치필렛', '휴지'])
  })

  it('이름으로 종류와 칸을 짐작한다', () => {
    expect(guessPlace('스카치필렛')).toEqual({ category: 'protein', place: 'main' })
    expect(guessPlace('트러플오일')).toEqual({ category: 'sauce', place: 'pantry' })
    expect(guessPlace('오트 우유')).toEqual({ category: 'drink', place: 'door' })
    expect(guessPlace('냉동 블루베리')).toEqual({ category: 'frozen', place: 'freezer' })
    expect(guessPlace('루꼴라')).toEqual({ category: 'veg', place: 'main' })
  })

  it('먹는 게 아닌 것 같으면 기본은 안 넣기, 지난번 선택이 있으면 그대로', () => {
    expect(looksLikeFood('비타민 C')).toBe(false)
    expect(looksLikeFood('스카치필렛')).toBe(true)
    const none = new Set<string>()
    expect(defaultChoice('비타민 C', undefined, none).keep).toBe(false)
    expect(defaultChoice('스카치필렛', undefined, none)).toEqual({ keep: true, category: 'protein', place: 'main' })
    expect(defaultChoice('스카치필렛', { keep: true, category: 'frozen', place: 'freezer' }, none)).toEqual({ keep: true, category: 'frozen', place: 'freezer' })
    // 레시피에 직접 적은 재료 이름이면 넣기
    expect(defaultChoice('약고추장소스', undefined, new Set(['약고추장소스'])).keep).toBe(true)
  })

  it('보관 일수 짐작: 고기는 짧게, 찬장은 세지 않음, 냉동실은 두 달', () => {
    expect(shelfGuess('protein', 'main')).toBe(3)
    expect(shelfGuess('sauce', 'pantry')).toBeNull()
    expect(shelfGuess('protein', 'freezer')).toBe(60)
  })

  it('참치액은 이제 재료 목록에 있다', () => {
    expect(catalogMatch('참치액')).toBe('참치액')
    expect(catalogMatch('참치액젓')).toBe('참치액')
  })
})
