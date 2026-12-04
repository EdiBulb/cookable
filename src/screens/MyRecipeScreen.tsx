import { useRef, useState, useEffect } from 'react'
import { clearShared, peekShared } from '../lib/share'
import { Link, useNavigate, useParams } from 'react-router-dom'
import type { MyRecipe, RecipeType } from '../types'
import { searchCatalog } from '../data/catalog'
import { normalize } from '../lib/recommend'
import { catalogMatch, parseMulti } from '../lib/cartInput'
import { MultiAddRow } from '../components/MultiAddRow'
import { parseSteps } from '../lib/custom'
import { getMyRecipe, newMyRecipeId, removeMyRecipe, saveMyRecipe } from '../store/custom'
import { MinusCircleIcon, PlusIcon } from '../components/icons'
import { BottomSheet } from '../components/BottomSheet'
import { track } from '../lib/analytics'

const TYPES: RecipeType[] = ['국·찌개', '밥·덮밥', '면', '볶음·구이', '반찬', '분식·간식', '양식']

/** 나만의 레시피를 처음부터 직접 만들기 / 고치기 (/my-recipe/new, /my-recipe/:id) */
export function MyRecipeScreen() {
  const { id = 'new' } = useParams()
  const navigate = useNavigate()
  const existing = id === 'new' ? undefined : getMyRecipe(id)
  // 유튜브 등에서 "공유"로 들어온 링크 (새로 만들 때만)
  const [shared] = useState(() => (id === 'new' ? peekShared() : null))
  useEffect(() => clearShared(), [])

  const [name, setName] = useState(existing?.name ?? shared?.title ?? '')
  const [type, setType] = useState<RecipeType>(existing?.type ?? '볶음·구이')
  const [minutes, setMinutes] = useState(String(existing?.minutes ?? 15))
  const [servings, setServings] = useState(String(existing?.servings ?? 1))
  const [ingredients, setIngredients] = useState<{ name: string; amount: string }[]>(existing?.ingredients ?? [])
  const [steps, setSteps] = useState((existing?.steps ?? []).join('\n'))
  const [note, setNote] = useState(existing?.note ?? shared?.link ?? '')
  const [draft, setDraft] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const draftRef = useRef<HTMLInputElement>(null)

  if (id !== 'new' && !existing) {
    return (
      <main className="screen">
        <p>레시피를 찾을 수 없어요.</p>
        <Link to="/">레시피 목록으로</Link>
      </main>
    )
  }

  const taken = new Set(ingredients.map((i) => i.name))
  const suggestions = searchCatalog(draft, 5, normalize).filter((c) => !taken.has(c.name))
  /** 재료를 추가해도 키패드가 내려가지 않게 */
  const holdFocus = (e: { preventDefault: () => void }) => e.preventDefault()

  /** 쉼표로 여러 개를 적어도 한 번에 (이미 있는 재료·중복은 건너뜀) */
  const addIngredients = (raws: string[]) => {
    setDraft('')
    draftRef.current?.focus({ preventScroll: true })
    const fresh = [...new Set(raws.map((r) => r.trim()).filter((n) => n && !taken.has(n)))]
    if (fresh.length === 0) return
    setIngredients((list) => [...list, ...fresh.map((n) => ({ name: n, amount: '' }))])
    setError(null)
  }
  const addIngredient = (raw: string) => addIngredients([raw])
  const multi = parseMulti(draft)

  const save = () => {
    if (!name.trim()) return setError('레시피 이름을 적어 주세요')
    // 영상 링크나 메모만 먼저 저장해 두고 재료는 나중에 적어도 된다
    if (ingredients.length === 0 && !note.trim()) return setError('재료를 하나 이상 넣어 주세요')
    const now = Date.now()
    const recipe: MyRecipe = {
      id: existing?.id ?? newMyRecipeId(),
      name: name.trim(),
      type,
      minutes: Math.max(1, Number(minutes) || 15),
      servings: Math.max(1, Number(servings) || 1),
      ingredients: ingredients.map((i) => ({ name: i.name, amount: i.amount.trim() })),
      steps: parseSteps(steps),
      note: note.trim() || undefined,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    }
    saveMyRecipe(recipe)
    track('my_recipe_saved', { first: !existing, ingredients: recipe.ingredients.length, steps: recipe.steps.length, type, has_note: Boolean(recipe.note) })
    navigate(`/recipes/${recipe.id}`, { replace: true })
  }

  return (
    <main style={{ background: 'var(--bg)', minHeight: '100dvh', paddingBottom: 60 }}>
      <header className="edit-top">
        <button type="button" onClick={() => navigate(-1)}>
          취소
        </button>
        <h1>{existing ? '내 레시피 고치기' : '새 레시피 만들기'}</h1>
        <button type="button" className="save" onClick={save}>
          저장
        </button>
      </header>

      <div className="screen" style={{ paddingTop: 18, gap: 20 }}>
        {shared && (
          <p className="note-good" style={{ textAlign: 'left' }}>
            공유한 링크를 아래 "참고한 영상 · 메모"에 넣어 뒀어요. 이름만 확인하고 저장해도 되고, 재료는 나중에 적어도 돼요.
          </p>
        )}
        {error && (
          <p className="account-error" role="alert" style={{ margin: 0 }}>
            {error}
          </p>
        )}

        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <label htmlFor="my-name" className="edit-label">
            이름
          </label>
          <input
            id="my-name"
            className="edit-input"
            value={name}
            placeholder="예: 자취방 김치 볶음 우동"
            onChange={(e) => {
              setName(e.target.value)
              setError(null)
            }}
          />
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <span className="edit-label">종류</span>
          <div className="type-chips">
            {TYPES.map((t) => (
              <button key={t} type="button" className="pill" aria-pressed={type === t} onClick={() => setType(t)}>
                {t}
              </button>
            ))}
          </div>
        </div>

        <div style={{ display: 'flex', gap: 12 }}>
          <label className="mini-field">
            <span className="edit-label">시간(분)</span>
            <input className="edit-input" inputMode="numeric" value={minutes} onChange={(e) => setMinutes(e.target.value.replace(/\D/g, ''))} />
          </label>
          <label className="mini-field">
            <span className="edit-label">몇 인분</span>
            <input className="edit-input" inputMode="numeric" value={servings} onChange={(e) => setServings(e.target.value.replace(/\D/g, ''))} />
          </label>
        </div>

        <section style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between' }}>
            <span className="edit-label">재료</span>
            <span className="row-sub" style={{ fontSize: 12 }}>
              {ingredients.length}개
            </span>
          </div>
          <div className="card">
            {ingredients.map((a, i) => (
              <div key={a.name} className="edit-row">
                <span className="edit-name">{a.name}</span>
                <input
                  className="edit-amount"
                  aria-label={`${a.name} 양`}
                  placeholder="양 (예: 1큰술)"
                  value={a.amount}
                  onChange={(e) => setIngredients((list) => list.map((x, j) => (j === i ? { ...x, amount: e.target.value } : x)))}
                />
                <button
                  type="button"
                  className="icon-ghost"
                  aria-label={`${a.name} 빼기`}
                  onClick={() => setIngredients((list) => list.filter((_, j) => j !== i))}
                >
                  <MinusCircleIcon size={18} />
                </button>
              </div>
            ))}
            <form
              style={{ padding: '10px 12px', display: 'flex', flexDirection: 'column', gap: 6 }}
              onSubmit={(e) => {
                e.preventDefault()
                if (multi.length > 0) addIngredients(multi.map((t) => t.name))
                else addIngredient(catalogMatch(draft) ?? draft)
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, height: 44, padding: '0 12px', borderRadius: 10, background: 'var(--bg)' }}>
                <PlusIcon size={18} style={{ color: 'var(--brand)', flex: 'none' }} />
                <input
                  ref={draftRef}
                  aria-label="재료 추가"
                  placeholder="재료 추가 (쉼표로 여러 개: 김치, 우동면)"
                  autoComplete="off"
                  enterKeyHint="enter"
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  style={{ flex: 1, minWidth: 0, border: 0, background: 'transparent', fontFamily: 'inherit', fontSize: 15, color: 'var(--ink)', outline: 'none' }}
                />
              </div>
              {multi.length > 0 && (
                <div className="suggest" style={{ marginTop: 0 }}>
                  <MultiAddRow tokens={multi} taken={taken} onAdd={() => addIngredients(multi.map((t) => t.name))} holdFocus={holdFocus} />
                </div>
              )}
              {draft.trim() && multi.length === 0 && (
                <div className="suggest" style={{ marginTop: 0 }}>
                  {suggestions.map((c) => (
                    <button key={c.name} type="button" className="suggest-row" onPointerDown={holdFocus} onMouseDown={holdFocus} onClick={() => addIngredient(c.name)}>
                      <span>{c.name}</span>
                      <span className="row-sub">추가</span>
                    </button>
                  ))}
                  {!suggestions.some((c) => c.name === draft.trim() || c.name === normalize(draft)) && (
                    <button type="button" className="suggest-row" onPointerDown={holdFocus} onMouseDown={holdFocus} onClick={() => addIngredient(draft)}>
                      <span>"{draft.trim()}" 그대로 추가</span>
                      <span className="row-sub">목록에 없는 재료</span>
                    </button>
                  )}
                </div>
              )}
            </form>
          </div>
          <p className="subtitle" style={{ margin: 0, fontSize: 12.5 }}>
            재료 목록에 있는 이름으로 넣으면 냉장고와 비교해서 추천에 나와요.
          </p>
        </section>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <label htmlFor="my-steps" className="edit-label">
            만드는 법 <span style={{ fontWeight: 500, color: 'var(--muted)' }}>(한 줄에 한 단계, 선택)</span>
          </label>
          <textarea
            id="my-steps"
            className="edit-input edit-textarea"
            rows={6}
            value={steps}
            placeholder={'우동면을 30초 데쳐요.\n팬에 김치와 대파를 볶아요.\n우동면을 넣고 간을 맞춰요.'}
            onChange={(e) => setSteps(e.target.value)}
          />
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <label htmlFor="my-note" className="edit-label">
            참고한 영상 · 메모 <span style={{ fontWeight: 500, color: 'var(--muted)' }}>(선택)</span>
          </label>
          <input id="my-note" className="edit-input" value={note} placeholder="유튜브 링크나 나만의 팁" onChange={(e) => setNote(e.target.value)} />
        </div>

        {existing && (
          <button type="button" className="danger-link" onClick={() => setConfirmDelete(true)}>
            이 레시피 지우기
          </button>
        )}
      </div>

      {confirmDelete && existing && (
        <BottomSheet label="레시피 지우기 확인" onClose={() => setConfirmDelete(false)}>
          <h2 style={{ fontSize: 20 }}>"{existing.name}"을(를) 지울까요?</h2>
          <p className="subtitle" style={{ margin: 0 }}>
            지우면 되돌릴 수 없어요. 해먹은 요리 기록은 남아요.
          </p>
          <button
            type="button"
            className="btn"
            style={{ background: '#b42318' }}
            onClick={() => {
              removeMyRecipe(existing.id)
              track('my_recipe_deleted')
              navigate('/', { replace: true })
            }}
          >
            지우기
          </button>
          <button
            type="button"
            className="btn"
            style={{ background: 'transparent', color: 'var(--muted)', height: 44, fontSize: 15 }}
            onClick={() => setConfirmDelete(false)}
          >
            취소
          </button>
        </BottomSheet>
      )}
    </main>
  )
}

