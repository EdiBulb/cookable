import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { track } from '../lib/analytics'
import type { Recipe } from '../types'
import { useKitchen } from '../store/KitchenContext'
import { useRecipes } from '../store/custom'
import { useHistory } from '../store/history'
import { useWishes } from '../store/wish'
import { useDiet } from '../store/diet'
import { setPlanMeals, setPlanSlots, usePlan } from '../store/plan'
import { blockedBy } from '../lib/diet'
import { urgentItems, dayLabel } from '../lib/expiry'
import { searchRecipes } from '../lib/recommend'
import { lookupFrom } from '../lib/progress'
import { pastOf, type PickContext } from '../lib/pick'
import {
  addDays,
  autoPlan,
  clearSlot,
  dateKey,
  dayName,
  daysFromToday,
  keyToTime,
  MEAL_LABEL,
  MEALS,
  missingFor,
  setSlot,
  slotKey,
  suggestFor,
  swapSlots,
  weekOf,
  type Meal,
  type Missing,
  type PlanSlot,
} from '../lib/plan'
import { BottomSheet } from '../components/BottomSheet'
import { BackIcon, CartIcon, CheckIcon, ChevronIcon, PlusIcon, SearchIcon } from '../components/icons'

const md = (key: string) => {
  const d = new Date(keyToTime(key))
  return `${d.getMonth() + 1}월 ${d.getDate()}일`
}

function rangeLabel(week: string[]): string {
  const a = new Date(keyToTime(week[0]))
  const b = new Date(keyToTime(week[6]))
  return a.getMonth() === b.getMonth() ? `${md(week[0])} ~ ${b.getDate()}일` : `${md(week[0])} ~ ${md(week[6])}`
}

const where = (m: Pick<Missing, 'date' | 'meal'>) => `${dayName(m.date)}요일 ${MEAL_LABEL[m.meal]}`

type At = Pick<PlanSlot, 'date' | 'meal'>

export function PlanScreen() {
  const navigate = useNavigate()
  const { state, dispatch } = useKitchen()
  const plan = usePlan()
  const all = useRecipes()
  const diet = useDiet()
  const history = useHistory()
  const wishes = useWishes()
  const [offset, setOffset] = useState(0)
  const [editing, setEditing] = useState<At | null>(null)
  const [autoOpen, setAutoOpen] = useState(false)
  const [shopOpen, setShopOpen] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)

  const now = Date.now()
  const today = dateKey(now)
  const week = weekOf(keyToTime(addDays(today, offset * 7)))
  const byId = useMemo(() => new Map(all.map((r) => [r.id, r])), [all])
  const recipes = useMemo(() => all.filter((r) => blockedBy(r, diet).length === 0), [all, diet])
  const ctx: PickContext = useMemo(() => ({ logs: history, wishes, lookup: lookupFrom(all) }), [history, wishes, all])

  const slots = plan.slots
  const at = new Map(slots.map((s) => [slotKey(s), s]))
  const total = 7 * plan.meals.length
  const planned = week.reduce((n, d) => n + plan.meals.filter((m) => at.has(`${d}|${m}`)).length, 0)
  // 이번에 보고 있는 주에서, 오늘부터의 식단에 필요한데 없는 재료
  const missing = missingFor(slots.filter((s) => week.includes(s.date)), all, state.fridge, now)
  const missingBySlot = new Map<string, number>()
  for (const m of missing) missingBySlot.set(slotKey(m), (missingBySlot.get(slotKey(m)) ?? 0) + 1)

  const save = (next: PlanSlot[]) => {
    setPlanSlots(next)
    setNotice(null)
  }
  const toggleMeal = (m: Meal) => {
    const next = plan.meals.includes(m) ? plan.meals.filter((x) => x !== m) : [...plan.meals, m]
    if (next.length === 0) return
    setPlanMeals(next)
    track('plan_meals', { meals: next.length })
  }

  return (
    <main className="screen screen--plain" style={{ paddingBottom: missing.length > 0 || notice ? 150 : 40 }}>
      <header className="header-row">
        <button type="button" className="icon-btn icon-btn--ghost" aria-label="뒤로" onClick={() => navigate(-1)}>
          <BackIcon />
        </button>
        <h1 className="title" style={{ fontSize: 22, margin: 0 }}>
          이번 주 식단
        </h1>
      </header>

      <div className="plan-week">
        <div style={{ flex: 1 }}>
          <p className="plan-range">{rangeLabel(week)}</p>
          <p className="subtitle" style={{ margin: '2px 0 0' }}>
            {planned === 0 ? '아직 정한 식단이 없어요' : `${total}끼 중 ${planned}끼를 정했어요`}
          </p>
        </div>
        <button type="button" className="plan-nav" aria-label="지난 주" onClick={() => setOffset((o) => o - 1)}>
          <BackIcon size={18} />
        </button>
        <button type="button" className="plan-nav" aria-label="다음 주" onClick={() => setOffset((o) => o + 1)}>
          <ChevronIcon size={18} />
        </button>
      </div>

      <div className="plan-tools">
        <div className="pills" role="group" aria-label="식단에 넣을 끼니" style={{ margin: 0, padding: 0, flex: 1 }}>
          {MEALS.map((m) => (
            <button key={m} type="button" className="pill" aria-pressed={plan.meals.includes(m)} onClick={() => toggleMeal(m)}>
              {MEAL_LABEL[m]}
            </button>
          ))}
        </div>
        <button type="button" className="btn btn--outline" onClick={() => setAutoOpen(true)}>
          자동으로 짜기
        </button>
      </div>

      {offset === 0 && daysFromToday(week[6], now) <= 1 && (
        <button
          type="button"
          className="fold-row"
          onClick={() => {
            setOffset(1)
            track('plan_next_week')
          }}
        >
          이번 주는 {daysFromToday(week[6], now) === 0 ? '오늘이 마지막 날이에요' : '이틀 남았어요'}
          <span className="count">다음 주 식단 짜기</span>
          <ChevronIcon style={{ flex: 'none', color: 'var(--muted)' }} />
        </button>
      )}

      {week.map((date) => {
        const i = daysFromToday(date, now)
        // 지난 날은 기록이 있을 때만 보여 준다 (오늘이 맨 위에 오게)
        if (i < 0 && !plan.meals.some((m) => at.has(`${date}|${m}`))) return null
        return (
          <section key={date} className="plan-day" data-today={i === 0} data-past={i < 0} aria-label={`${dayName(date)}요일`}>
            <div className="plan-day-head">
              <span className="plan-day-name">{dayName(date)}요일</span>
              <span className="row-sub" style={{ display: 'inline' }}>
                {md(date)}
                {i === 0 ? ' · 오늘' : ''}
              </span>
            </div>
            {plan.meals.map((meal) => {
              const slot = at.get(`${date}|${meal}`)
              const recipe = slot?.recipeId ? byId.get(slot.recipeId) : undefined
              const buy = missingBySlot.get(`${date}|${meal}`) ?? 0
              return (
                <button
                  key={meal}
                  type="button"
                  className="plan-row"
                  disabled={i < 0}
                  aria-label={`${dayName(date)}요일 ${MEAL_LABEL[meal]} ${slot ? slotText(slot, recipe) : '정하기'}`}
                  onClick={() => setEditing({ date, meal })}
                >
                  <span className="plan-meal">{MEAL_LABEL[meal]}</span>
                  {slot ? (
                    <>
                      <span className="plan-name" data-kind={slot.kind} data-done={!!slot.done}>
                        {slot.done && <CheckIcon size={14} style={{ marginRight: 4, color: 'var(--brand)' }} />}
                        {slotText(slot, recipe)}
                      </span>
                      <span className="plan-tags">
                        {buy > 0 && <span className="plan-tag">살 재료 {buy}개</span>}
                        {buy === 0 && slot.why && !slot.done && (
                          <span className="plan-tag" data-kind={slot.why.includes('먼저') ? 'warn' : 'wish'}>
                            {slot.why.replace(' · 먼저 먹어요', '')}
                          </span>
                        )}
                      </span>
                    </>
                  ) : (
                    i >= 0 && (
                      <span className="plan-add">
                        <PlusIcon size={15} />
                        정하기
                      </span>
                    )
                  )}
                </button>
              )
            })}
          </section>
        )
      })}

      {(missing.length > 0 || notice) && (
        <div className="bottom-bar">
          {notice ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <span style={{ flex: 1, fontSize: 14, fontWeight: 700, color: 'var(--brand)' }}>{notice}</span>
              <Link to="/cart" className="btn btn--outline" style={{ textDecoration: 'none' }}>
                장바구니 보기
              </Link>
            </div>
          ) : (
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <span style={{ flex: 1, fontSize: 14, fontWeight: 700, color: 'var(--ink-2)' }}>부족한 재료 {missing.length}개</span>
              <button type="button" className="btn" style={{ width: 'auto', padding: '0 18px', gap: 8 }} onClick={() => setShopOpen(true)}>
                <CartIcon size={18} />
                장바구니에 담기
              </button>
            </div>
          )}
        </div>
      )}

      {editing && (
        <SlotSheet
          target={editing}
          slot={at.get(slotKey(editing))}
          week={week}
          slots={slots}
          recipes={recipes}
          byId={byId}
          ctx={ctx}
          onSave={(next, how) => {
            save(next)
            setEditing(null)
            track('plan_set', { how, meal: editing.meal })
          }}
          onClose={() => setEditing(null)}
        />
      )}

      {autoOpen && (
        <AutoSheet
          week={week}
          meals={plan.meals}
          slots={slots}
          recipes={recipes}
          ctx={ctx}
          onApply={(next, info) => {
            save(next)
            setAutoOpen(false)
            track('plan_auto', info)
          }}
          onClose={() => setAutoOpen(false)}
        />
      )}

      {shopOpen && (
        <ShopSheet
          missing={missing}
          inCart={new Set(state.cart.filter((c) => !c.done).map((c) => c.name))}
          onAdd={(picked) => {
            // 식단이 바뀌어 이제 필요 없어진 "식단 재료"는 장바구니에서 뺀다 (직접 담은 건 그대로)
            const need = new Set(missing.map((m) => m.name))
            for (const c of state.cart) if (c.source === 'plan' && !c.done && !need.has(c.name)) dispatch({ type: 'removeFromCart', id: c.id })
            for (const m of picked) dispatch({ type: 'addToCart', name: m.name, source: 'plan', note: `${where(m)} ${m.recipe}` })
            track('cart_add', { source: 'plan', count: picked.length })
            setShopOpen(false)
            setNotice(`장바구니에 ${picked.length}개 담았어요`)
          }}
          onClose={() => setShopOpen(false)}
        />
      )}
    </main>
  )
}

function slotText(slot: PlanSlot, recipe?: Recipe): string {
  if (slot.kind === 'out') return '외식 · 약속'
  if (slot.kind === 'leftover') return '남은 음식'
  if (slot.kind === 'text') return slot.text ?? ''
  return recipe?.name ?? '지워진 레시피'
}

// ---------- 한 끼 고르기 ----------

function SlotSheet({
  target,
  slot,
  week,
  slots,
  recipes,
  byId,
  ctx,
  onSave,
  onClose,
}: {
  target: At
  slot?: PlanSlot
  week: string[]
  slots: PlanSlot[]
  recipes: Recipe[]
  byId: Map<string, Recipe>
  ctx: PickContext
  onSave: (next: PlanSlot[], how: string) => void
  onClose: () => void
}) {
  const { state } = useKitchen()
  const [query, setQuery] = useState('')
  const [text, setText] = useState('')
  const q = query.trim()
  const current = slot?.recipeId ? byId.get(slot.recipeId) : undefined
  // 이 칸을 뺀 식단 기준으로 추천 (지금 들어 있는 요리도 다시 후보가 되게)
  const others = clearSlot(slots, target)
  const picks = suggestFor(target, { existing: others, recipes, fridge: state.fridge, ctx })
  const past = pastOf(ctx.logs, ctx.lookup)
  const inWeek = new Set(others.filter((s) => week.includes(s.date)).map((s) => s.recipeId))
  const again = recipes
    .filter((r) => (past.count.get(r.baseId ?? r.id) ?? 0) >= 2 && !inWeek.has(r.id) && !picks.some((p) => p.recipe.id === r.id))
    .sort((a, b) => (past.count.get(b.baseId ?? b.id) ?? 0) - (past.count.get(a.baseId ?? a.id) ?? 0))
    .slice(0, 3)
  const found = q ? searchRecipes(recipes, state.fridge, q).slice(0, 6) : []

  const put = (s: Omit<PlanSlot, 'date' | 'meal'>, how: string) => onSave(setSlot(slots, { ...target, ...s, auto: false }), how)
  const choose = (r: Recipe, how: string) => put({ kind: 'recipe', recipeId: r.id }, how)

  return (
    <BottomSheet label={`${dayName(target.date)}요일 ${MEAL_LABEL[target.meal]} 고르기`} onClose={onClose}>
      <div>
        <h2 style={{ fontSize: 20 }}>
          {dayName(target.date)}요일 {MEAL_LABEL[target.meal]}
        </h2>
        <p className="subtitle">{md(target.date)} · 직접 고른 칸은 자동으로 다시 짜도 바뀌지 않아요.</p>
      </div>

      {slot && (
        <div className="plan-current">
          <strong style={{ fontSize: 15 }}>{slotText(slot, current)}</strong>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {current && (
              <Link to={`/recipes/${current.id}`} className="btn btn--outline" style={{ textDecoration: 'none' }}>
                레시피 보기
              </Link>
            )}
            <button type="button" className="btn btn--outline" onClick={() => onSave(clearSlot(slots, target), 'clear')}>
              비우기
            </button>
          </div>
          <div>
            <p className="field-label" style={{ margin: '4px 0 8px' }}>
              다른 날로 옮기기
            </p>
            <div className="chips">
              {week
                .filter((d) => d !== target.date && daysFromToday(d) >= 0)
                .map((d) => (
                  <button key={d} type="button" className="pill pill--sm" onClick={() => onSave(swapSlots(slots, target, { date: d, meal: target.meal }), 'move')}>
                    {dayName(d)}
                  </button>
                ))}
            </div>
          </div>
        </div>
      )}

      <label className="search">
        <SearchIcon style={{ color: 'var(--muted)', flex: 'none' }} />
        <input type="search" aria-label="요리 검색" placeholder="요리 이름이나 재료로 찾기" value={query} onChange={(e) => setQuery(e.target.value)} />
      </label>

      {q ? (
        <div className="suggest" style={{ marginTop: 0 }}>
          {found.length === 0 ? (
            <p className="subtitle" style={{ margin: 0, padding: '14px 16px' }}>
              "{q}" 레시피가 없어요. 아래 "직접 적기"로 넣을 수 있어요.
            </p>
          ) : (
            found.map((m) => (
              <button key={m.recipe.id} type="button" className="suggest-row" onClick={() => choose(m.recipe, 'search')}>
                <span>{m.recipe.name}</span>
                <span className="row-sub" data-muted={m.missing.length > 0}>
                  {m.missing.length === 0 ? '있는 재료로' : `살 재료 ${m.missing.length}개`}
                </span>
              </button>
            ))
          )}
        </div>
      ) : (
        <>
          {picks.length > 0 && (
            <div>
              <p className="field-label" style={{ margin: '0 0 8px' }}>
                이날 추천
              </p>
              <div className="suggest" style={{ marginTop: 0 }}>
                {picks.map((c) => (
                  <button key={c.recipe.id} type="button" className="suggest-row" onClick={() => choose(c.recipe, 'suggest')}>
                    <span style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 2, padding: '8px 0', textAlign: 'left' }}>
                      <span>{c.recipe.name}</span>
                      <span className="plan-tag" data-kind={c.why?.includes('먼저') ? 'warn' : c.why ? 'wish' : undefined}>
                        {c.missing.length > 0 ? `살 재료 ${c.missing.length}개 (${c.missing.join(', ')})` : (c.why ?? '있는 재료로')}
                      </span>
                    </span>
                    <span className="row-sub" data-muted="true">
                      {c.recipe.minutes}분
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}
          {again.length > 0 && (
            <div>
              <p className="field-label" style={{ margin: '0 0 8px' }}>
                또 해먹기
              </p>
              <div className="chips">
                {again.map((r) => (
                  <button key={r.id} type="button" className="pill pill--sm" onClick={() => choose(r, 'again')}>
                    {r.name}
                  </button>
                ))}
              </div>
            </div>
          )}
        </>
      )}

      <div>
        <p className="field-label" style={{ margin: '0 0 8px' }}>
          요리 말고
        </p>
        <div className="chips">
          <button type="button" className="pill pill--sm" onClick={() => put({ kind: 'out' }, 'out')}>
            외식 · 약속
          </button>
          <button type="button" className="pill pill--sm" onClick={() => put({ kind: 'leftover' }, 'leftover')}>
            남은 음식
          </button>
        </div>
        <form
          className="diet-add"
          style={{ marginTop: 10 }}
          onSubmit={(e) => {
            e.preventDefault()
            if (text.trim()) put({ kind: 'text', text: text.trim() }, 'text')
          }}
        >
          <input aria-label="직접 적기" placeholder="직접 적기 (예: 샐러드 도시락)" value={text} onChange={(e) => setText(e.target.value)} />
          <button type="submit" className="btn btn--outline" disabled={!text.trim()}>
            넣기
          </button>
        </form>
      </div>
    </BottomSheet>
  )
}

// ---------- 자동으로 짜기 ----------

function AutoSheet({
  week,
  meals,
  slots,
  recipes,
  ctx,
  onApply,
  onClose,
}: {
  week: string[]
  meals: Meal[]
  slots: PlanSlot[]
  recipes: Recipe[]
  ctx: PickContext
  onApply: (next: PlanSlot[], info: { mode: string; filled: number; open: number }) => void
  onClose: () => void
}) {
  const { state } = useKitchen()
  const all = useRecipes()
  const now = Date.now()
  const preview = useMemo(() => {
    const base = { existing: slots, recipes, fridge: state.fridge, ctx, dates: week, meals }
    const keep = new Set(slots.filter((s) => !(s.auto && !s.done)).map(slotKey))
    // 채울 수 있는 칸: 오늘부터, 켜 둔 끼니 중 직접 정하지 않은 칸
    const open = week.filter((d) => daysFromToday(d, now) >= 0).reduce((n, d) => n + meals.filter((m) => !keep.has(`${d}|${m}`)).length, 0)
    const count = (p: PlanSlot[]) => p.filter((s) => s.auto && !s.done && week.includes(s.date) && daysFromToday(s.date, now) >= 0 && meals.includes(s.meal)).length
    const fridge = autoPlan({ ...base, mode: 'fridge' })
    const shop = autoPlan({ ...base, mode: 'shop' })
    return {
      open,
      fridge: { plan: fridge, filled: count(fridge) },
      shop: { plan: shop, filled: count(shop), buy: missingFor(shop.filter((s) => week.includes(s.date)), all, state.fridge, now).length },
    }
    // 시트를 열었을 때의 냉장고·식단 기준으로 한 번만
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  // 있는 재료로 절반도 못 채우면 장보기 포함을 먼저 권한다
  const [mode, setMode] = useState<'fridge' | 'shop'>(preview.fridge.filled * 2 >= preview.open ? 'fridge' : 'shop')
  const urgent = urgentItems(state.fridge, now).filter((u) => u.days >= 0).slice(0, 5)
  const chosen = preview[mode]

  const option = (m: 'fridge' | 'shop', title: string, desc: string) => (
    <button type="button" className="plan-option" aria-pressed={mode === m} onClick={() => setMode(m)}>
      <span className="plan-radio" aria-hidden="true" />
      <span style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
        <strong style={{ fontSize: 15 }}>{title}</strong>
        <span className="row-sub" style={{ fontSize: 13, lineHeight: 1.45 }}>
          {desc}
        </span>
      </span>
    </button>
  )

  return (
    <BottomSheet label="자동으로 짜기" onClose={onClose}>
      <div>
        <h2 style={{ fontSize: 20 }}>자동으로 짜기</h2>
        <p className="subtitle">
          {meals.map((m) => MEAL_LABEL[m]).join(' · ')} 칸을 채워요. 직접 고른 칸과 끝낸 칸은 그대로 둬요.
        </p>
      </div>
      {preview.open === 0 ? (
        <p className="note-good">채울 빈 칸이 없어요.</p>
      ) : (
        <>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {option('fridge', '있는 재료로만', `장을 안 봐도 되는 만큼만 채워요. 지금은 ${preview.open}칸 중 ${preview.fridge.filled}칸이에요.`)}
            {option('shop', '장 볼 것도 포함', `${preview.open}칸 중 ${preview.shop.filled}칸을 채우고, 살 재료 ${preview.shop.buy}개를 알려 줘요.`)}
          </div>
          {urgent.length > 0 && (
            <div className="plan-urgent">
              <span>먼저 먹어야 하는 재료부터 앞 요일에 넣어요</span>
              <div className="chips" style={{ gap: 6 }}>
                {urgent.map((u) => (
                  <span key={u.name} className="eat-chip" style={{ height: 30 }}>
                    {u.name}
                    <span className="dday">{dayLabel(u.days)}</span>
                  </span>
                ))}
              </div>
            </div>
          )}
          <p className="subtitle" style={{ margin: 0 }}>
            남은 양은 한 번 쓸 때마다 한 단계 줄어든다고 보고 짜요. 실제와 다를 수 있어요.
          </p>
          <button type="button" className="btn" disabled={chosen.filled === 0} onClick={() => onApply(chosen.plan, { mode, filled: chosen.filled, open: preview.open })}>
            {chosen.filled === 0 ? '지금 재료로는 채울 수 있는 칸이 없어요' : `${chosen.filled}칸 채우기`}
          </button>
        </>
      )}
    </BottomSheet>
  )
}

// ---------- 장 볼 재료 ----------

function ShopSheet({ missing, inCart, onAdd, onClose }: { missing: Missing[]; inCart: Set<string>; onAdd: (picked: Missing[]) => void; onClose: () => void }) {
  const [off, setOff] = useState<Set<string>>(new Set())
  const fresh = missing.filter((m) => !inCart.has(m.name))
  const picked = fresh.filter((m) => !off.has(m.name))
  const first = missing[0]
  return (
    <BottomSheet label="식단에 필요한 재료" onClose={onClose}>
      <div>
        <h2 style={{ fontSize: 20 }}>이번 주 식단에 {missing.length}개가 필요해요</h2>
        <p className="subtitle">식단에는 있는데 냉장고에 없는 재료예요. 여러 요리에 겹치는 재료는 한 번만 넣었어요.</p>
      </div>
      <div className="card">
        {missing.map((m) => {
          const already = inCart.has(m.name)
          const on = !already && !off.has(m.name)
          return (
            <button
              key={m.name}
              type="button"
              className="row plan-buy"
              aria-pressed={on}
              disabled={already}
              onClick={() =>
                setOff((s) => {
                  const next = new Set(s)
                  if (next.has(m.name)) next.delete(m.name)
                  else next.add(m.name)
                  return next
                })
              }
            >
              <span className="plan-check" aria-hidden="true">
                {on && <CheckIcon size={14} />}
              </span>
              <span className="row-main">
                {m.name}
                <span className="row-sub">{already ? '이미 장바구니에 있어요' : `${where(m)} ${m.recipe}`}</span>
              </span>
            </button>
          )
        })}
      </div>
      {first && (
        <p className="subtitle" style={{ margin: 0 }}>
          가장 먼저 필요한 건 {where(first)}이에요.
        </p>
      )}
      <button type="button" className="btn" disabled={picked.length === 0} onClick={() => onAdd(picked)}>
        {picked.length === 0 ? '담을 재료가 없어요' : `${picked.length}개 장바구니에 담기`}
      </button>
    </BottomSheet>
  )
}
