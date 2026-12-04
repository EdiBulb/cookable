import { useState } from 'react'
import { track } from '../lib/analytics'
import type { Recipe } from '../types'
import { addDays, dateKey, dayName, keyToTime, mealAt, MEAL_LABEL, MEALS, setSlot, slotKey, type Meal } from '../lib/plan'
import { getPlan, setPlanSlots } from '../store/plan'
import { BottomSheet } from './BottomSheet'

/** 레시피 화면에서 "식단에 넣기": 오늘부터 일주일 중 하루와 끼니를 고른다 */
export function PlanAddSheet({ recipe, byId, onDone, onClose }: { recipe: Recipe; byId: Map<string, Recipe>; onDone: (label: string) => void; onClose: () => void }) {
  const today = dateKey(Date.now())
  const days = Array.from({ length: 7 }, (_, i) => addDays(today, i))
  const [date, setDate] = useState(today)
  const [meal, setMeal] = useState<Meal>(mealAt())
  const slots = getPlan().slots
  const taken = slots.find((s) => slotKey(s) === `${date}|${meal}`)
  const takenName = taken ? (taken.kind === 'recipe' ? byId.get(taken.recipeId ?? '')?.name : taken.kind === 'out' ? '외식 · 약속' : taken.kind === 'leftover' ? '남은 음식' : taken.text) : undefined

  const add = () => {
    setPlanSlots(setSlot(slots, { date, meal, kind: 'recipe', recipeId: recipe.id, auto: false }))
    track('plan_set', { how: 'detail', meal })
    onDone(`${date === today ? '오늘' : `${dayName(date)}요일`} ${MEAL_LABEL[meal]}`)
  }

  return (
    <BottomSheet label="식단에 넣기" onClose={onClose}>
      <div>
        <h2 style={{ fontSize: 20 }}>언제 해 먹을까요?</h2>
        <p className="subtitle">"{recipe.name}" 넣을 날과 끼니를 골라 주세요.</p>
      </div>
      <div className="plan-days" role="group" aria-label="날짜">
        {days.map((d) => (
          <button key={d} type="button" className="pill" aria-pressed={date === d} onClick={() => setDate(d)}>
            {dayName(d)}
            <span>{d === today ? '오늘' : `${new Date(keyToTime(d)).getDate()}일`}</span>
          </button>
        ))}
      </div>
      <div className="chips" role="group" aria-label="끼니">
        {MEALS.map((m) => (
          <button key={m} type="button" className="pill" aria-pressed={meal === m} onClick={() => setMeal(m)}>
            {MEAL_LABEL[m]}
          </button>
        ))}
      </div>
      {takenName && (
        <p className="note-warn" style={{ margin: 0, fontWeight: 500 }}>
          이 칸에는 이미 "{takenName}" 식단이 있어요. 넣으면 바뀌어요.
        </p>
      )}
      <button type="button" className="btn" onClick={add}>
        식단에 넣기
      </button>
    </BottomSheet>
  )
}
