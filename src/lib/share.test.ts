import { describe, expect, it } from 'vitest'
import { cleanTitle, parseShared } from './share'

const q = (o: Record<string, string>) => `?${new URLSearchParams(o)}`

describe('공유로 받은 링크', () => {
  it('안드로이드 유튜브: 링크는 text에, 제목은 title에', () => {
    expect(parseShared(q({ title: 'Watch "초간단 계란밥 #shorts #자취요리" on YouTube', text: 'https://youtube.com/shorts/AbC123?si=xyz' }))).toEqual({
      link: 'https://youtube.com/shorts/AbC123?si=xyz',
      title: '초간단 계란밥',
    })
  })

  it('한국어 제목 포장도 걷어 낸다', () => {
    expect(cleanTitle("YouTube에서 '5분 김치볶음밥' 보기")).toBe('5분 김치볶음밥')
    expect(cleanTitle('대패삼겹 숙주볶음 - YouTube')).toBe('대패삼겹 숙주볶음')
  })

  it('글과 링크가 text에 같이 들어와도 링크를 찾고, 글을 제목으로 쓴다', () => {
    expect(parseShared(q({ text: '두부조림 레시피 https://www.instagram.com/reel/XYZ/' }))).toEqual({ link: 'https://www.instagram.com/reel/XYZ/', title: '두부조림 레시피' })
  })

  it('url 칸이 있으면 그걸 먼저', () => {
    expect(parseShared(q({ url: 'https://a.example/1', text: 'https://b.example/2' }))?.link).toBe('https://a.example/1')
  })

  it('링크가 없으면 공유가 아니다 (체험 모드 주소 등)', () => {
    expect(parseShared('?demo=1')).toBeNull()
    expect(parseShared('')).toBeNull()
    expect(parseShared(q({ text: '그냥 글' }))).toBeNull()
  })

  it('긴 제목은 줄인다', () => {
    expect(cleanTitle('가'.repeat(60))).toHaveLength(41)
  })
})
