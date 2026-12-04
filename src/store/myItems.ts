import type { KeepChoice } from '../lib/cartInput'
import { IS_DEMO } from '../lib/demo'

/**
 * 재료 목록에 없는 이름을 장 봤을 때 "주방에 넣을까요?"에 답한 것을 기억한다.
 * (스카치필렛 = 넣기·육류, 비타민 = 안 넣기) 다음에 같은 이름을 사면 그 답이 기본값이 된다.
 */
const KEY = IS_DEMO ? 'cookable:myitems:demo' : 'cookable:myitems:v1'

function read(): Record<string, KeepChoice> {
  try {
    const p = JSON.parse(localStorage.getItem(KEY) ?? '{}') as unknown
    return p && typeof p === 'object' && !Array.isArray(p) ? (p as Record<string, KeepChoice>) : {}
  } catch {
    return {}
  }
}

let items = read()

export function getMyItems(): Record<string, KeepChoice> {
  return items
}

export function rememberMyItems(next: Record<string, KeepChoice>): void {
  items = { ...items, ...next }
  try {
    localStorage.setItem(KEY, JSON.stringify(items))
  } catch {
    // 저장이 막힌 환경이면 이번만
  }
}
