import { useEffect, useMemo, useRef, useState } from 'react'
import { track } from '../lib/analytics'
import { Link } from 'react-router-dom'
import { useRecipes } from '../store/custom'
import { summarize, useHistory, whenLabel } from '../store/history'
import { PencilIcon } from '../components/icons'
import { matchRecipe, ownedSet, recommend, searchRecipes, type Match } from '../lib/recommend'
import { useKitchen } from '../store/KitchenContext'
import type { RecipeType } from '../types'
import { CheckIcon, ChevronIcon, GridIcon, ListIcon, PlusIcon, SearchIcon } from '../components/icons'
import { RecipeThumb, recipePhoto } from '../components/RecipeThumb'
import { dayLabel, urgencyOf, urgentItems } from '../lib/expiry'
import { blockedBy, dietSummary, isDietActive, isLight, isMild } from '../lib/diet'
import { useDiet } from '../store/diet'
import { EmptyFridgeButton } from '../components/EmptyFridge'
import { WishList } from '../components/WishList'
import { useWishes } from '../store/wish'
import { TodayPick } from '../components/TodayPick'
import { demoteRecent, type PickContext } from '../lib/pick'
import { lookupFrom } from '../lib/progress'
import { PlanToday } from '../components/PlanToday'
import { usePlan } from '../store/plan'
import { todayNext, weekOf } from '../lib/plan'

/** 레시피 카드 한 장: 부족한 재료가 있으면 바로 장바구니에 담을 수 있다 */
function RecipeCard({ match, blocked = [] }: { match: Match; blocked?: string[] }) {
  const { state, dispatch } = useKitchen()
  const { recipe, needed, missing, uses } = match
  const inCart = new Set(state.cart.filter((c) => !c.done).map((c) => c.name))
  const toBuy = missing.filter((m) => !inCart.has(m))
  const ready = missing.length === 0
  const isBlocked = blocked.length > 0

  const addAll = () => {
    for (const name of toBuy) {
      dispatch({ type: 'addToCart', name, source: 'recipe', note: `${recipe.name}에 필요해요` })
    }
    track('cart_add', { source: 'recipe', count: toBuy.length, recipe: recipe.name, where: 'list' })
  }

  return (
    <div
      className={`recipe-card${isBlocked ? ' recipe-card--blocked' : ''}`}
      style={{ flexDirection: 'column', alignItems: 'stretch', gap: 0 }}
    >
      <Link
        to={`/recipes/${recipe.id}`}
        style={{ display: 'flex', gap: 14, alignItems: 'center', textDecoration: 'none', color: 'inherit' }}
      >
        <RecipeThumb recipe={recipe} />
        <span style={{ flex: 1, minWidth: 0 }}>
          <h3>
            {recipe.name}
            {recipe.custom && <span className="mine-tag">내 레시피</span>}
          </h3>
          <p className="recipe-meta">
            {recipe.type} · {recipe.minutes}분 · {recipe.difficulty}
          </p>
          {recipe.ingredients.length === 0 ? (
            <p className="recipe-meta">재료를 아직 안 적었어요</p>
          ) : ready ? (
            <p className="recipe-uses">{needed.join(' · ')}</p>
          ) : (
            <p className="recipe-meta">
              없는 재료: <b style={{ color: '#b4531a' }}>{missing.join(', ')}</b>
            </p>
          )}
          {isBlocked && <p className="recipe-blocked">내 식단에 맞지 않아요 · {blocked.join(', ')}</p>}
          {uses && uses.length > 0 && (
            <p className="recipe-rescue">
              {uses.map((u) => `${u.name} ${dayLabel(u.days)}`).join(' · ')} 사용
            </p>
          )}
        </span>
        <span className="score" style={ready ? undefined : { color: '#9a4514', background: 'var(--warn-soft)' }}>
          {needed.length - missing.length}/{needed.length}
        </span>
      </Link>
      {!ready && !isBlocked && (
        <div className="missing-row" style={{ justifyContent: 'flex-end' }}>
          <button
            type="button"
            className="btn btn--outline"
            aria-pressed={toBuy.length === 0}
            disabled={toBuy.length === 0}
            onClick={addAll}
          >
            {toBuy.length === 0
              ? '장바구니에 담았어요'
              : missing.length === 1
                ? `${missing[0]} 장바구니에 담기`
                : `부족한 ${toBuy.length}개 장바구니에 담기`}
          </button>
        </div>
      )}
    </div>
  )
}

/** 타일 한 장: 사진 + 작은 이름 (자세한 건 누르면 상세에서) */
function RecipeTile({ match, blocked = [] }: { match: Match; blocked?: string[] }) {
  const { recipe, missing, uses } = match
  const ready = missing.length === 0
  const isBlocked = blocked.length > 0
  const hasPhoto = Boolean(recipePhoto(recipe.baseId ?? recipe.id))
  return (
    <Link
      to={`/recipes/${recipe.id}`}
      className={`recipe-tile${isBlocked ? ' recipe-card--blocked' : ''}${recipe.custom ? ' recipe-tile--mine' : ''}`}
      aria-label={`${recipe.name}${recipe.custom ? ', 내 레시피' : ''}, ${isBlocked ? '내 식단에 맞지 않아요' : ready ? '바로 만들 수 있어요' : `재료 ${missing.length}개 부족`}`}
    >
      <span className="tile-photo-wrap">
        <RecipeThumb recipe={recipe} className="tile-photo" fullName />
        {!isBlocked && (
          <span className="tile-badge" data-ready={ready && recipe.ingredients.length > 0}>
            {recipe.ingredients.length === 0 ? '재료 안 적음' : ready ? '바로 가능' : `${missing.length}개 부족`}
          </span>
        )}
        {recipe.custom && (
          <span className="tile-mine" aria-hidden="true">
            <PencilIcon size={12} />
          </span>
        )}
        {/* 사진이 있을 때만 이름을 사진 안 오른쪽 아래에 (사진이 없으면 타일 가운데에 이미 이름이 있음) */}
        {hasPhoto && <span className="tile-overlay-name">{recipe.name}</span>}
      </span>
      {isBlocked ? (
        <span className="tile-sub tile-sub--blocked">식단에 안 맞음</span>
      ) : uses && uses.length > 0 ? (
        <span className="tile-sub tile-sub--rescue">
          {uses[0].name} {dayLabel(uses[0].days)}
        </span>
      ) : null}
    </Link>
  )
}

type RecipeView = 'tile' | 'list'
const VIEW_KEY = 'cookable:recipe-view'

function readView(): RecipeView {
  try {
    return localStorage.getItem(VIEW_KEY) === 'list' ? 'list' : 'tile'
  } catch {
    return 'tile'
  }
}

function ViewToggle({ view, onChange }: { view: RecipeView; onChange: (v: RecipeView) => void }) {
  return (
    <div className="view-toggle" role="group" aria-label="보기 방식">
      <button type="button" aria-label="타일로 보기" aria-pressed={view === 'tile'} onClick={() => onChange('tile')}>
        <GridIcon size={18} />
      </button>
      <button type="button" aria-label="목록으로 보기" aria-pressed={view === 'list'} onClick={() => onChange('list')}>
        <ListIcon size={18} />
      </button>
    </div>
  )
}

/** 보기 방식에 따라 타일 격자 또는 카드 목록 */
function RecipeResults({ items, view }: { items: { m: Match; blocked?: string[] }[]; view: RecipeView }) {
  if (view === 'tile') {
    return (
      <div className="recipe-grid">
        {items.map(({ m, blocked }) => (
          <RecipeTile key={m.recipe.id} match={m} blocked={blocked} />
        ))}
      </div>
    )
  }
  return (
    <>
      {items.map(({ m, blocked }) => (
        <RecipeCard key={m.recipe.id} match={m} blocked={blocked} />
      ))}
    </>
  )
}

const TYPES: RecipeType[] = ['국·찌개', '밥·덮밥', '면', '볶음·구이', '반찬', '분식·간식', '양식']

export function RecipesScreen() {
  const { state } = useKitchen()
  const [query, setQuery] = useState('')
  const [type, setType] = useState<RecipeType | 'all'>('all')
  const [light, setLight] = useState(false)
  const [mild, setMild] = useState(false)
  // 나만의 레시피 / 해먹은 요리 모아 보기 (켜면 추천 대신 그 목록)
  const [mode, setMode] = useState<'all' | 'mine' | 'cooked' | 'wish'>('all')
  const history = useHistory()
  const wishes = useWishes()
  const [view, setViewState] = useState<RecipeView>(readView)
  // 추천 1개를 먼저 보여 주고, 전체 목록은 접어 둔다 (고르는 부담 줄이기)
  const [showAllCook, setShowAllCook] = useState(false)
  const listRef = useRef<HTMLElement>(null)
  const plan = usePlan()
  // 오늘 식단이 있어도 "다른 거"를 누르면 이번엔 추천을 보여 준다
  const [skipPlan, setSkipPlan] = useState(false)
  const [showAllMore, setShowAllMore] = useState(false)
  const previewCount = view === 'tile' ? 6 : 5 // 타일은 3열이라 두 줄을 꽉 채우는 6개
  const setView = (v: RecipeView) => {
    setViewState(v)
    try {
      localStorage.setItem(VIEW_KEY, v)
    } catch {
      // 저장이 막힌 환경이면 이번만
    }
    track('recipe_view_mode', { view: v })
  }
  const diet = useDiet()
  const dietOn = isDietActive(diet)
  const q = query.trim()
  // 내 식단(알러지·베지테리안·싫어하는 재료)은 늘, 가벼운/안 매운 메뉴는 켰을 때만
  const recipes = useRecipes()
  const owned = ownedSet(state.fridge)
  const mine = recipes
    .filter((r) => r.custom)
    .map((r) => ({ m: matchRecipe(r, owned), blocked: blockedBy(r, diet) }))
  const cooked = summarize(history)
  const byId = new Map(recipes.map((r) => [r.id, r]))
  const planned = todayNext(plan.slots)
  const plannedRecipe = planned?.recipeId ? byId.get(planned.recipeId) : undefined
  const thisWeek = new Set(weekOf(Date.now()))
  const plannedCount = plan.slots.filter((s) => thisWeek.has(s.date)).length
  const toggleMode = (m: 'mine' | 'cooked' | 'wish') => {
    const next = mode === m ? 'all' : m
    setMode(next)
    track('recipe_filter', { type: m, on: next === m })
  }
  const allowed = recipes.filter((r) => blockedBy(r, diet).length === 0)
  const pool = allowed.filter(
    (r) =>
      (type === 'all' || r.type === type) &&
      (!light || isLight(r)) &&
      (!mild || isMild(r)),
  )
  const { canCook: canCookRaw, oneMore } = recommend(pool, state.fridge)
  // 추천·목록 순서에 해먹은 기록과 해볼 요리를 반영 (최근 3일 안에 먹은 건 뒤로)
  const pickCtx: PickContext = useMemo(() => ({ logs: history, wishes, lookup: lookupFrom(recipes) }), [history, wishes, recipes])
  const canCook = demoteRecent(canCookRaw, pickCtx)
  const filtering = type !== 'all' || light || mild
  // 바로 만들 수 있는 요리가 3개 이상이면 "하나만 더 사면 돼요"는 한 줄로 접어 둔다
  const foldMore = canCook.length >= 3
  const openAll = () => {
    setShowAllCook(true)
    window.setTimeout(() => listRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60)
  }
  // 검색은 숨기지 않고, 식단에 안 맞는 건 이유와 함께 맨 아래로
  const found = searchRecipes(recipes, state.fridge, q).map((m) => ({ m, blocked: blockedBy(m.recipe, diet) }))
  const results = [...found.filter((x) => x.blocked.length === 0), ...found.filter((x) => x.blocked.length > 0)]
  const emptyFridge = state.fridge.length === 0
  // 지난 재료는 추천하지 않고, 오늘~3일 안에 먹을 재료만
  const eatFirst = urgentItems(state.fridge).filter((u) => u.days >= 0)

  // 첫 화면에서 추천이 몇 개 나왔는지 (앱의 핵심 지표)
  useEffect(() => {
    track('recipe_home', { fridge_count: state.fridge.length, can_cook: canCook.length, one_more: oneMore.length })
    // 화면에 들어올 때 한 번만
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // 검색은 입력이 1초 멈추면 기록 (결과 0개인 검색어 = 다음에 넣을 레시피 후보)
  useEffect(() => {
    if (!q) return
    const t = window.setTimeout(() => track('recipe_search', { query: q, results: results.length }), 1000)
    return () => window.clearTimeout(t)
  }, [q, results.length])

  return (
    <main className="screen screen--with-fab">
      <header>
        <span className="eyebrow">Cookable</span>
        <h1 className="title">오늘 뭐 해 먹지?</h1>
      </header>

      <label className="search">
        <SearchIcon style={{ color: 'var(--muted)', flex: 'none' }} />
        <input
          type="search"
          aria-label="먹고 싶은 요리나 재료 검색"
          placeholder="먹고 싶은 요리나 재료 검색"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </label>

      {dietOn && (
        <Link to="/diet" className="diet-on">
          <span>내 식단 적용 중 · {dietSummary(diet)}</span>
          <ChevronIcon style={{ flex: 'none' }} />
        </Link>
      )}

      {q ? (
        <section style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div className="section-head">
            <h2 className="section-title">"{q}" 검색 결과</h2>
            <span className="count">{results.length}개</span>
            <ViewToggle view={view} onChange={setView} />
          </div>
          {results.length === 0 ? (
            <div className="empty-state">
              <p>
                아직 "{q}" 레시피가 없어요.
                <br />
                레시피는 계속 늘려갈게요.
              </p>
            </div>
          ) : (
            <>
              <RecipeResults items={results} view={view} />
            </>
          )}
        </section>
      ) : emptyFridge && mode === 'all' ? (
        <div className="empty-state">
          <p>
            냉장고에 있는 재료를 넣으면
            <br />
            지금 바로 만들 수 있는 요리를 찾아 드려요.
          </p>
          <Link to="/add" className="btn">
            재료 넣기
          </Link>
          <p style={{ fontSize: 12 }}>먹고 싶은 요리가 있다면 위에서 검색해 보세요</p>
          <div className="pills" style={{ justifyContent: 'center', flexWrap: 'wrap', marginTop: 4 }}>
            <button type="button" className="pill pill--mine" onClick={() => toggleMode('mine')}>
              <PencilIcon size={14} />
              나만의 레시피{mine.length > 0 ? ` ${mine.length}` : ''}
            </button>
            <button type="button" className="pill pill--mine" onClick={() => toggleMode('cooked')}>
              <CheckIcon size={14} />
              해먹은 요리{cooked.length > 0 ? ` ${cooked.length}` : ''}
            </button>
            <button type="button" className="pill pill--mine" onClick={() => toggleMode('wish')}>
              해볼 요리{wishes.length > 0 ? ` ${wishes.length}` : ''}
            </button>
          </div>
        </div>
      ) : (
        <>
          {mode === 'all' && planned && plannedRecipe && !skipPlan ? (
            <PlanToday
              slot={planned}
              recipe={plannedRecipe}
              missing={matchRecipe(plannedRecipe, owned).missing}
              onOther={() => {
                setSkipPlan(true)
                track('plan_home_skip')
              }}
            />
          ) : (
            mode === 'all' && canCook.length > 0 && <TodayPick key={`${type}-${light}-${mild}`} canCook={canCook} ctx={pickCtx} onShowAll={openAll} />
          )}
          {mode === 'all' && (
            <Link to="/plan" className="fold-row" style={{ textDecoration: 'none' }} onClick={() => track('plan_open', { where: 'home', planned: plannedCount })}>
              이번 주 식단
              <span className="count">{plannedCount > 0 ? `${plannedCount}끼 정했어요` : '짜 보기'}</span>
              <ChevronIcon style={{ flex: 'none', color: 'var(--muted)' }} />
            </Link>
          )}
          {eatFirst.length > 0 && (
            <section className="eat-first" aria-label="먼저 먹어야 할 재료">
              <p className="eat-first-title">먼저 먹어야 해요</p>
              <div className="chips">
                {eatFirst.map((u) => (
                  <button
                    key={u.name}
                    type="button"
                    className="eat-chip"
                    onClick={() => {
                      setQuery(u.name)
                      track('eat_first_tap', { days: u.days })
                    }}
                  >
                    {u.name}
                    <span className="dday" data-u={urgencyOf(u.days)}>
                      {dayLabel(u.days)}
                    </span>
                  </button>
                ))}
              </div>
            </section>
          )}
          <div className="pills" role="group" aria-label="요리 종류">
            <button type="button" className="pill pill--mine" aria-pressed={mode === 'mine'} onClick={() => toggleMode('mine')}>
              <PencilIcon size={14} />
              나만의 레시피{mine.length > 0 ? ` ${mine.length}` : ''}
            </button>
            <button type="button" className="pill pill--mine" aria-pressed={mode === 'cooked'} onClick={() => toggleMode('cooked')}>
              <CheckIcon size={14} />
              해먹은 요리{cooked.length > 0 ? ` ${cooked.length}` : ''}
            </button>
            <button type="button" className="pill pill--mine" aria-pressed={mode === 'wish'} onClick={() => toggleMode('wish')}>
              해볼 요리{wishes.length > 0 ? ` ${wishes.length}` : ''}
            </button>
            {/* 종류·가벼운 메뉴 칩은 목록을 펼쳤을 때만 (추천만 보는 동안엔 고를 게 적게) */}
            {(mode !== 'all' || showAllCook || filtering || canCook.length === 0) && (
              <>
              <span className="pill-sep" aria-hidden="true" />
              <button
                type="button"
                className="pill"
                aria-pressed={light}
                onClick={() => {
                  setLight((v) => !v)
                  track('recipe_filter', { type: 'light', on: !light })
                }}
              >
                가벼운 메뉴
              </button>
              <button
                type="button"
                className="pill"
                aria-pressed={mild}
                onClick={() => {
                  setMild((v) => !v)
                  track('recipe_filter', { type: 'mild', on: !mild })
                }}
              >
                안 매운 메뉴
              </button>
              <span className="pill-sep" aria-hidden="true" />
              {(['all', ...TYPES] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  className="pill"
                  aria-pressed={type === t}
                  onClick={() => {
                    setType(t)
                    track('recipe_filter', { type: t })
                  }}
                >
                  {t === 'all' ? '전체' : t}
                </button>
              ))}
              </>
            )}
          </div>
          {mode === 'wish' ? (
            <WishList recipes={recipes} />
          ) : mode === 'mine' ? (
            <section style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div className="section-head">
                <h2 className="section-title">나만의 레시피</h2>
                <span className="count">{mine.length}개</span>
                {mine.length > 0 && <ViewToggle view={view} onChange={setView} />}
              </div>
              <Link to="/my-recipe/new" className="new-recipe-btn" onClick={() => track('my_recipe_new_open')}>
                <PlusIcon size={18} />새 레시피 직접 만들기
              </Link>
              {mine.length === 0 ? (
                <div className="empty-state">
                  <p>
                    아직 나만의 레시피가 없어요.
                    <br />
                    위에서 처음부터 만들거나, 레시피를 열고 "나만의 레시피 만들기"로 고쳐 보세요.
                  </p>
                </div>
              ) : (
                <RecipeResults items={mine} view={view} />
              )}
            </section>
          ) : mode === 'cooked' ? (
            <section style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div className="section-head">
                <h2 className="section-title">해먹은 요리</h2>
                <span className="count">{cooked.length}개</span>
              </div>
              {cooked.length === 0 ? (
                <div className="empty-state">
                  <p>
                    아직 기록이 없어요.
                    <br />
                    요리하고 "요리 끝! 쓴 재료 체크하기"를 누르면 여기에 쌓여요.
                  </p>
                </div>
              ) : (
                <div className="card">
                  {cooked.map((c) => {
                    const r = byId.get(c.recipeId)
                    const inner = (
                      <>
                        {r ? <RecipeThumb recipe={r} /> : <span className="recipe-thumb">{c.name[0]}</span>}
                        <span className="row-main">
                          {r?.name ?? c.name}
                          {r?.custom && <span className="mine-tag">내 레시피</span>}
                          <span className="row-sub">
                            {whenLabel(c.lastAt)} · {c.count}번 해먹었어요
                          </span>
                        </span>
                      </>
                    )
                    return r ? (
                      <Link key={c.recipeId} to={`/recipes/${r.id}`} className="row cooked-row">
                        {inner}
                        <ChevronIcon style={{ color: 'var(--muted)', flex: 'none' }} />
                      </Link>
                    ) : (
                      <div key={c.recipeId} className="row cooked-row">
                        {inner}
                      </div>
                    )
                  })}
                </div>
              )}
            </section>
          ) : (
            <>
          {canCook.length === 0 ? (
            <section style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div className="section-head">
                <h2 className="section-title">지금 바로 만들 수 있어요</h2>
                <span className="count">0개</span>
              </div>
              <div className="empty-state">
                <p>아직 재료가 다 갖춰진 요리가 없어요. 아래에서 하나만 더 사면 되는 요리를 확인해 보세요.</p>
              </div>
            </section>
          ) : !showAllCook ? (
            canCook.length > 1 && (
              <button
                type="button"
                className="fold-row"
                aria-expanded={false}
                onClick={() => {
                  setShowAllCook(true)
                  track('recipe_more', { open: true, total: canCook.length })
                }}
              >
                지금 만들 수 있는 요리 모두 보기
                <span className="count">{canCook.length}개</span>
                <ChevronIcon style={{ flex: 'none', color: 'var(--muted)' }} />
              </button>
            )
          ) : (
            <section ref={listRef} style={{ display: 'flex', flexDirection: 'column', gap: 12, scrollMarginTop: 12 }}>
              <div className="section-head">
                <h2 className="section-title">지금 바로 만들 수 있어요</h2>
                <span className="count">{canCook.length}개</span>
                <ViewToggle view={view} onChange={setView} />
              </div>
              <RecipeResults items={canCook.map((m) => ({ m }))} view={view} />
              <button
                type="button"
                className="more-btn"
                aria-expanded={true}
                onClick={() => {
                  setShowAllCook(false)
                  track('recipe_more', { open: false, total: canCook.length })
                }}
              >
                접기
              </button>
            </section>
          )}

          {oneMore.length > 0 &&
            (foldMore && !showAllMore ? (
              <button
                type="button"
                className="fold-row"
                aria-expanded={false}
                onClick={() => {
                  setShowAllMore(true)
                  track('recipe_more', { open: true, total: oneMore.length, section: 'one_more' })
                }}
              >
                하나만 더 사면 돼요
                <span className="count">{oneMore.length}개</span>
                <ChevronIcon style={{ flex: 'none', color: 'var(--muted)' }} />
              </button>
            ) : (
              <section style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div className="section-head">
                  <h2 className="section-title">하나만 더 사면 돼요</h2>
                  <span className="count">{oneMore.length}개</span>
                </div>
                <RecipeResults items={(showAllMore ? oneMore : oneMore.slice(0, previewCount)).map((m) => ({ m }))} view={view} />
                {(foldMore || oneMore.length > previewCount) && (
                  <button
                    type="button"
                    className="more-btn"
                    aria-expanded={showAllMore}
                    onClick={() => {
                      setShowAllMore((v) => !v)
                      track('recipe_more', { open: !showAllMore, total: oneMore.length, section: 'one_more' })
                    }}
                  >
                    {showAllMore ? '접기' : `더보기 (${oneMore.length - previewCount}개 더)`}
                  </button>
                )}
              </section>
            ))}
            </>
          )}
        </>
      )}

      <EmptyFridgeButton />
    </main>
  )
}
