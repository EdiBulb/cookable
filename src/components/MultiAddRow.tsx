import type { MultiToken } from '../lib/cartInput'
/** "김치, 우동면, 대파" → 한 줄로 미리 보여 주고 한 번에 넣기 */
export function MultiAddRow({
  tokens,
  taken,
  onAdd,
  holdFocus,
}: {
  tokens: MultiToken[]
  taken: Set<string>
  onAdd: () => void
  holdFocus?: (e: { preventDefault: () => void }) => void
}) {
  const fresh = tokens.filter((t) => !taken.has(t.name))
  const unknown = fresh.filter((t) => !t.inCatalog).map((t) => t.name)
  return (
    <button type="button" className="suggest-row" disabled={fresh.length === 0} onPointerDown={holdFocus} onMouseDown={holdFocus} onClick={onAdd}>
      <span style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 2, minWidth: 0, textAlign: 'left' }}>
        <span>{fresh.length > 0 ? fresh.map((t) => t.name).join(' · ') : '이미 다 들어 있어요'}</span>
        {unknown.length > 0 && <span className="row-sub">목록에 없는 재료: {unknown.join(', ')}</span>}
      </span>
      {fresh.length > 0 && <span className="row-sub" style={{ flex: 'none' }}>{fresh.length}개 추가</span>}
    </button>
  )
}
