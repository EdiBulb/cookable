/**
 * 다른 앱(유튜브 등)의 "공유"에서 Cookable을 고르면, 설치된 앱이 ?title=…&text=…&url=… 로 열린다
 * (매니페스트의 share_target). 그 링크를 "새 레시피 직접 만들기"에 미리 넣어 준다.
 */

export interface Shared {
  link: string
  /** 영상 제목에서 뽑은 레시피 이름 후보 (없으면 빈 글자) */
  title: string
}

const KEY = 'cookable:shared'
const URL_RE = /https?:\/\/[^\s"'<>]+/i

/** 공유 제목에서 "YouTube에서 … 보기" 같은 포장과 해시태그를 걷어 낸다 */
export function cleanTitle(raw: string): string {
  let t = raw.replace(URL_RE, ' ').trim()
  const wrapped = t.match(/^Watch\s+["“](.+)["”]\s+on YouTube$/i) ?? t.match(/^YouTube에서\s*["“'‘]?(.+?)["”'’]?\s*보기$/)
  if (wrapped) t = wrapped[1]
  t = t
    .replace(/#\S+/g, ' ')
    .replace(/\s*[-|]\s*YouTube\s*$/i, '')
    .replace(/\s+/g, ' ')
    .trim()
  return t.length > 40 ? `${t.slice(0, 40).trim()}…` : t
}

/** 주소 뒤 물음표 부분에서 공유된 링크와 제목을 꺼낸다. 링크가 없으면 null */
export function parseShared(search: string): Shared | null {
  const p = new URLSearchParams(search)
  const title = p.get('title') ?? ''
  const text = p.get('text') ?? ''
  const url = p.get('url') ?? ''
  // 안드로이드는 url 칸을 비우고 링크를 text(가끔 title)에 넣어 준다
  const link = [url, text, title].map((s) => s.match(URL_RE)?.[0]).find(Boolean)
  if (!link) return null
  // text가 링크뿐이면 제목은 title에서, 아니면 text의 글에서
  const fromText = cleanTitle(text)
  return { link, title: cleanTitle(title) || fromText }
}

/** 앱이 열릴 때 한 번: 공유로 들어왔으면 링크를 잠깐 보관하고 새 레시피 화면으로 보낸다 */
export function captureShare(): Shared | null {
  try {
    const shared = parseShared(location.search)
    if (!shared) return null
    sessionStorage.setItem(KEY, JSON.stringify(shared))
    history.replaceState(null, '', `${location.pathname}#/my-recipe/new`)
    return shared
  } catch {
    return null
  }
}

/** 보관해 둔 공유 링크 (지우지 않고 읽기만) */
export function peekShared(): Shared | null {
  try {
    const raw = sessionStorage.getItem(KEY)
    return raw ? (JSON.parse(raw) as Shared) : null
  } catch {
    return null
  }
}

export function clearShared(): void {
  try {
    sessionStorage.removeItem(KEY)
  } catch {
    // 무시
  }
}
