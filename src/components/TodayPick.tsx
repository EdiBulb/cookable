import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { track } from '../lib/analytics'
import type { Match } from '../lib/recommend'
import { altsFor, cookAgain, rankPicks, type PickContext } from '../lib/pick'
import { RecipeThumb } from './RecipeThumb'

/** "다른 거"는 두 번까지. 끝없이 넘기면 고르는 피로가 그대로 돌아온다 */
const MAX_SWAPS = 2

/**
 * 홈 맨 위 "오늘은 이거 어때요?": 추천 1개 + 성격이 다른 후보 2개 + 또 해먹기.
 * 나머지 목록은 아래에 접혀 있다.
 */
export function TodayPick({ canCook, ctx, onShowAll }: { canCook: Match[]; ctx: PickContext; onShowAll: () => void }) {
  const [swaps, setSwaps] = useState(0)
  const ranked = useMemo(() => rankPicks(canCook, ctx), [canCook, ctx])
  const index = Math.min(swaps, ranked.length - 1)
  const main = ranked[index]

  // 추천이 몇 번 떴고 어떤 이유였는지 (받는 비율을 보려고)
  useEffect(() => {
    if (ranked[0]) track('pick_shown', { kind: ranked[0].kind, can_cook: ranked.length })
    // 화면에 들어올 때 한 번만
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  if (!main) return null

  // 이미 넘긴 요리는 후보에도 다시 내놓지 않는다
  const remaining = ranked.slice(index)
  const alts = altsFor(main, remaining, ctx)
  const shown = new Set([main.match.recipe.id, ...alts.map((a) => a.match.recipe.id)])
  const again = cookAgain(canCook, ctx, shown)
  const canSwap = index < Math.min(MAX_SWAPS, ranked.length - 1)
  const { recipe } = main.match
  const accept = (where: string) => track('pick_accept', { where, kind: main.kind, swaps: index })

  return (
    <section className="pick" aria-labelledby="pick-title">
      <h2 id="pick-title" className="section-title">
        오늘은 이거 어때요?
      </h2>
      <div className="pick-card" key={recipe.id}>
        <Link to={`/recipes/${recipe.id}`} className="pick-main" onClick={() => accept('card')}>
          <RecipeThumb recipe={recipe} className="pick-photo" />
          <span className="pick-body">
            <span className="pick-reason" data-kind={main.kind}>
              {main.reason}
            </span>
            <span className="pick-name">
              {recipe.name}
              {recipe.custom && <span className="mine-tag">내 레시피</span>}
            </span>
            <span className="recipe-meta" style={{ margin: 0 }}>
              {recipe.type} · {recipe.minutes}분 · {recipe.difficulty}
            </span>
          </span>
        </Link>
        <div className="pick-actions">
          <Link to={`/recipes/${recipe.id}`} className="btn" onClick={() => accept('button')}>
            이걸로 할게요
          </Link>
          {canSwap ? (
            <button
              type="button"
              className="pick-swap"
              onClick={() => {
                setSwaps(index + 1)
                track('pick_swap', { n: index + 1 })
              }}
            >
              다른 거
            </button>
          ) : (
            ranked.length > 1 && (
              <button
                type="button"
                className="pick-swap"
                onClick={() => {
                  track('pick_show_all', { swaps: index })
                  onShowAll()
                }}
              >
                모두 보기
              </button>
            )
          )}
        </div>
      </div>

      {alts.length > 0 && (
        <div className="pick-alts">
          {alts.map((a) => (
            <Link key={a.match.recipe.id} to={`/recipes/${a.match.recipe.id}`} className="pick-alt" onClick={() => accept('alt')}>
              <span className="pick-alt-label">{a.label}</span>
              <span className="pick-alt-name">{a.match.recipe.name}</span>
              <span className="row-sub">{a.match.recipe.minutes}분</span>
            </Link>
          ))}
        </div>
      )}

      {again.length > 0 && (
        <div className="pick-again">
          <span>또 해먹기</span>
          {again.map((m) => (
            <Link key={m.recipe.id} to={`/recipes/${m.recipe.id}`} className="eat-chip" onClick={() => accept('again')}>
              {m.recipe.name}
            </Link>
          ))}
        </div>
      )}
    </section>
  )
}
