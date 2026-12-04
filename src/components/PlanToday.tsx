import { Link } from 'react-router-dom'
import { track } from '../lib/analytics'
import type { Recipe } from '../types'
import { dayName, MEAL_LABEL, type PlanSlot } from '../lib/plan'
import { RecipeThumb } from './RecipeThumb'

/** 홈 맨 위: 이번 주 식단에서 오늘 차례인 요리 ("오늘은 이거 어때요?" 자리) */
export function PlanToday({ slot, recipe, missing, onOther }: { slot: PlanSlot; recipe: Recipe; missing: string[]; onOther: () => void }) {
  const meal = MEAL_LABEL[slot.meal]
  return (
    <section className="pick" aria-labelledby="plan-today-title">
      <h2 id="plan-today-title" className="section-title">
        오늘 {meal}은 정해 뒀어요
      </h2>
      <div className="pick-card">
        <Link to={`/recipes/${recipe.id}`} className="pick-main" onClick={() => track('plan_home_accept', { where: 'card', meal: slot.meal })}>
          <RecipeThumb recipe={recipe} className="pick-photo" />
          <span className="pick-body">
            <span className="pick-reason">
              이번 주 식단 · {dayName(slot.date)}요일 {meal}
            </span>
            <span className="pick-name">
              {recipe.name}
              {recipe.custom && <span className="mine-tag">내 레시피</span>}
            </span>
            {missing.length > 0 ? (
              <span className="plan-tag" data-kind="warn">
                없는 재료: {missing.join(', ')}
              </span>
            ) : (
              slot.why && (
                <span className="plan-tag" data-kind={slot.why.includes('먼저') ? 'warn' : 'wish'}>
                  {slot.why}
                </span>
              )
            )}
            <span className="recipe-meta" style={{ margin: 0 }}>
              {recipe.type} · {recipe.minutes}분 · {recipe.difficulty}
            </span>
          </span>
        </Link>
        <div className="pick-actions">
          <Link to={`/recipes/${recipe.id}`} className="btn" onClick={() => track('plan_home_accept', { where: 'button', meal: slot.meal })}>
            이걸로 할게요
          </Link>
          <button type="button" className="pick-swap" onClick={onOther}>
            다른 거
          </button>
        </div>
      </div>
    </section>
  )
}
