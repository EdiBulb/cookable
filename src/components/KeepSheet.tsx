import { useState } from 'react'
import type { Category, Place } from '../types'
import { CATEGORIES, CATEGORY_LABEL, PLACE_LABEL } from '../data/catalog'
import { PLACE_OF, shelfGuess, type KeepChoice } from '../lib/cartInput'
import { optionLabel, quickOptions } from '../lib/expiry'
import { BottomSheet } from './BottomSheet'

const PLACES = Object.keys(PLACE_LABEL) as Place[]

export interface KeepAnswer extends KeepChoice {
  name: string
  /** 며칠 뒤까지 먹을지. null = 날짜를 세지 않는 재료 */
  days: number | null
}

/**
 * 장보기를 끝낼 때, 재료 목록에 없는 이름마다 "내 주방에 넣을까요?"를 묻는다.
 * 넣는다면 종류, 둘 칸, 언제까지 먹을지를 같이 정한다.
 */
export function KeepSheet({
  names,
  defaults,
  others,
  onConfirm,
  onClose,
}: {
  names: string[]
  defaults: Record<string, KeepChoice>
  /** 물어볼 필요 없이 바로 냉장고에 들어가는 재료 수 */
  others: number
  onConfirm: (answers: KeepAnswer[]) => void
  onClose: () => void
}) {
  const [answers, setAnswers] = useState<Record<string, KeepAnswer>>(() =>
    Object.fromEntries(names.map((n) => [n, { name: n, ...defaults[n], days: shelfGuess(defaults[n].category, defaults[n].place) }])),
  )
  const [placeOpen, setPlaceOpen] = useState<string | null>(null)
  const patch = (name: string, next: Partial<KeepAnswer>) => setAnswers((a) => ({ ...a, [name]: { ...a[name], ...next } }))
  const kept = names.filter((n) => answers[n].keep).length

  return (
    <BottomSheet label="내 주방에 넣을까요?" onClose={onClose}>
      <div>
        <h2 style={{ fontSize: 20 }}>내 주방에 넣을까요?</h2>
        <p className="subtitle" style={{ wordBreak: 'keep-all' }}>
          재료 목록에 없는 이름이에요. 요리에 쓰는 것만 넣으면 돼요.
          {others > 0 && ` 나머지 ${others}개는 바로 냉장고에 넣어요.`}
        </p>
      </div>

      {names.map((name) => {
        const a = answers[name]
        const shelf = shelfGuess(a.category, a.place)
        const setCategory = (category: Category) => {
          const place = PLACE_OF[category]
          patch(name, { category, place, days: shelfGuess(category, place) })
        }
        const setPlace = (place: Place) => patch(name, { place, days: shelfGuess(a.category, place) })
        return (
          <section key={name} className="keep-item" data-keep={a.keep} aria-label={name}>
            <div className="keep-head">
              <strong>{name}</strong>
              <div className="segmented" role="group" aria-label={`${name} 주방에 넣을지`}>
                <button type="button" aria-pressed={a.keep} onClick={() => patch(name, { keep: true })}>
                  넣기
                </button>
                <button type="button" aria-pressed={!a.keep} onClick={() => patch(name, { keep: false })}>
                  안 넣기
                </button>
              </div>
            </div>
            {a.keep && (
              <>
                <div className="field">
                  <span className="field-label">카테고리</span>
                  <div className="chips">
                    {CATEGORIES.map((c) => (
                      <button key={c} type="button" className="pill pill--sm" aria-pressed={a.category === c} onClick={() => setCategory(c)}>
                        {CATEGORY_LABEL[c]}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="field">
                  <span className="field-label" style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                    <span>어디에 둘까요?</span>
                    <button type="button" className="link-btn" aria-expanded={placeOpen === name} onClick={() => setPlaceOpen(placeOpen === name ? null : name)}>
                      {PLACE_LABEL[a.place]} · 바꾸기
                    </button>
                  </span>
                  {placeOpen === name && (
                    <div className="chips">
                      {PLACES.map((p) => (
                        <button key={p} type="button" className="pill pill--sm" aria-pressed={a.place === p} onClick={() => setPlace(p)}>
                          {PLACE_LABEL[p]}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
                <div className="field">
                  <span className="field-label">언제까지 먹을까요?</span>
                  {shelf === null ? (
                    <span className="row-sub">오래가는 재료라 날짜를 세지 않아요</span>
                  ) : (
                    <div className="useby-opts">
                      {quickOptions(shelf).map((n) => (
                        <button key={n} type="button" className="pill" aria-pressed={a.days === n} onClick={() => patch(name, { days: n })}>
                          {optionLabel(n)}
                          {n === shelf && <small>보통</small>}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </>
            )}
          </section>
        )
      })}

      <button type="button" className="btn" onClick={() => onConfirm(names.map((n) => answers[n]))}>
        {kept > 0 ? `장보기 끝! ${kept}개는 내 주방에 넣기` : '장보기 끝! 주방에는 안 넣기'}
      </button>
    </BottomSheet>
  )
}
