import { useEffect, useRef, type CSSProperties } from 'react'
import { GRADES, gradeProgress, MASTERY_AT, nextMastery, type CookResult } from '../lib/progress'
import chef1 from '../assets/levelup/chef-1.png'
import chef2 from '../assets/levelup/chef-2.png'
import chef3 from '../assets/levelup/chef-3.png'
import chef4 from '../assets/levelup/chef-4.png'
import chef5 from '../assets/levelup/chef-5.png'
import chef6 from '../assets/levelup/chef-6.png'

const CHEFS = [chef1, chef2, chef3, chef4, chef5, chef6]
const CHEF_ALT = ['앞치마를 두른', '목 스카프를 맨', '셰프 모자를 쓴', '셰프 재킷을 입은', '높은 모자에 국자를 든', '금빛 모자와 메달을 단']

/** 캐릭터 주위에 터지는 픽셀 조각: [x, y, 색, 지연(초)] */
const SPARKS: [number, number, string, number][] = [
  [-92, -38, '#f2b632', 0.5], [88, -50, '#1f6b45', 0.57], [-66, 44, '#1f6b45', 0.65],
  [100, 28, '#f2b632', 0.61], [-112, 6, '#d8683a', 0.69], [56, -84, '#d8683a', 0.55],
]
const MORE_SPARKS: [number, number, string, number][] = [
  [-40, -96, '#f2b632', 0.6], [112, -12, '#d8683a', 0.72], [-104, -70, '#1f6b45', 0.78],
  [30, 92, '#f2b632', 0.82], [-20, 100, '#d8683a', 0.7], [84, 76, '#1f6b45', 0.76],
]

interface CookDoneProps {
  name: string
  result: CookResult
  /** 남은 양을 고친 재료가 있었는지 */
  updated: boolean
  onHome: () => void
  onClose: () => void
}

function headline(name: string, r: CookResult): string {
  if (r.gradeAfter > r.gradeBefore) return `${GRADES[r.gradeAfter]}이 됐어요!`
  if (!r.gain.counted) return `${name} 완성!`
  if (r.masteryAfter > r.masteryBefore) {
    if (r.masteryAfter === MASTERY_AT.length) return `${name} 달인!`
    if (r.count === 1) return `첫 ${name} 완성!`
    return `${name} 별 ${r.masteryAfter}개!`
  }
  return `${r.count}번째 ${name}!`
}

function subline(r: CookResult, updated: boolean): string {
  if (r.gain.skipped === 'same-menu') return '같은 요리는 하루에 한 번만 숙련도가 올라요. 맛있게 드세요!'
  if (r.gain.skipped === 'daily-cap') return '숙련도는 하루 세 끼까지 올라요. 맛있게 드세요!'
  if (r.gradeAfter > r.gradeBefore) return '이번 요리로 요리사 등급이 올랐어요.'
  return updated ? '남은 양도 냉장고에 반영했어요. 맛있게 드세요!' : '맛있게 드세요!'
}

const Star = ({ on, fresh }: { on: boolean; fresh: boolean }) => (
  <svg className={`cd-star${on ? ' cd-star--on' : ''}${fresh ? ' cd-star--new' : ''}`} width="30" height="30" viewBox="0 0 24 24" aria-hidden="true">
    <path d="M12 2.5l2.9 6.2 6.6.8-4.9 4.6 1.3 6.6L12 17.4 6.1 20.7l1.3-6.6L2.5 9.5l6.6-.8z" strokeLinejoin="round" strokeWidth="1.6" />
  </svg>
)

/** "요리 끝!"을 저장한 뒤 화면 전체를 덮는 완료 화면 */
export function CookDone({ name, result: r, updated, onHome, onClose }: CookDoneProps) {
  const homeRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    homeRef.current?.focus({ preventScroll: true })
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = prev
    }
  }, [])

  const gradeUp = r.gradeAfter > r.gradeBefore
  const before = gradeProgress(r.xpBefore)
  const after = gradeProgress(r.xpAfter)
  const isTop = after.grade === GRADES.length - 1
  const next = nextMastery(r.count)
  const reasons = (
    [
      ['기본', r.gain.base],
      ['보통 난이도', r.gain.hard],
      ['처음 만든 요리', r.gain.firstMenu],
      ['오늘 첫 요리', r.gain.firstToday],
      ['먼저 먹을 재료 사용', r.gain.rescued],
      ['나만의 레시피', r.gain.custom],
    ] as [string, number][]
  ).filter(([, v]) => v > 0)
  const sparks = gradeUp ? [...SPARKS, ...MORE_SPARKS] : SPARKS
  const barStyle = { '--from': `${(gradeUp ? 0 : before.ratio) * 100}%`, '--to': `${after.ratio * 100}%` } as CSSProperties

  return (
    <div className="cook-done" role="dialog" aria-modal="true" aria-labelledby="cook-done-title">
      <div className="cook-done-inner">
        <p className="eyebrow cd-rise" style={{ margin: 0 }}>
          {gradeUp ? '등급이 올랐어요' : '요리 끝'}
        </p>

        <div className="cd-stage">
          <span className="cd-glow" aria-hidden="true" />
          {r.gain.counted && (
            <span aria-hidden="true">
              {sparks.map(([x, y, color, delay], i) => (
                <span key={i} className="cd-spark" style={{ left: `calc(50% + ${x}px)`, top: `calc(50% + ${y}px)`, background: color, animationDelay: `${delay}s` }} />
              ))}
            </span>
          )}
          <img className="cd-chef" src={CHEFS[r.gradeAfter]} alt={`${CHEF_ALT[r.gradeAfter]} 꼬마 셰프`} width={128} height={144} />
        </div>

        <h1 id="cook-done-title" className="cd-title cd-rise" style={{ animationDelay: '0.55s' }}>
          {headline(name, r)}
        </h1>
        <p className="cd-sub cd-rise" style={{ animationDelay: '0.65s' }}>
          {subline(r, updated)}
        </p>

        {r.gain.counted && (
          <div className="cd-xp cd-rise" style={{ animationDelay: '0.75s' }}>
            <strong>+{r.gain.total} XP</strong>
            <span>{reasons.map(([label, v]) => `${label} ${v}`).join(' · ')}</span>
          </div>
        )}

        <section className="cd-card cd-rise" style={{ animationDelay: '0.85s' }} aria-label="이 요리 숙련도">
          <div className="cd-card-head">
            <span>이 요리 숙련도</span>
            <span className="row-sub">{r.count}번 만들었어요</span>
          </div>
          <div className="cd-stars" role="img" aria-label={r.masteryAfter >= MASTERY_AT.length ? '달인' : `별 ${Math.min(r.masteryAfter, 3)}개`}>
            {[1, 2, 3].map((i) => (
              <Star key={i} on={r.masteryAfter >= i} fresh={r.masteryAfter > r.masteryBefore && r.masteryAfter === i} />
            ))}
            <span className={`cd-master${r.masteryAfter >= 4 ? ' cd-master--on' : ''}${r.masteryAfter === 4 && r.masteryBefore < 4 ? ' cd-star--new' : ''}`}>달인</span>
          </div>
          <p className="cd-note">
            {next ? (
              <>
                <b>{next.left}번</b> 더 만들면 {next.label}
              </>
            ) : (
              '이 요리의 달인이에요'
            )}
          </p>
        </section>

        <section className="cd-card cd-rise" style={{ animationDelay: '0.95s' }} aria-label="요리사 등급">
          <div className="cd-card-head">
            <span>{GRADES[after.grade]}</span>
            <span className="row-sub">{isTop ? '최고 등급' : `다음 · ${GRADES[after.grade + 1]}`}</span>
          </div>
          <div className="cd-bar" aria-hidden="true">
            <span style={barStyle} />
          </div>
          <p className="cd-note">
            {isTop ? (
              '수라상까지 다 차렸어요'
            ) : (
              <>
                <b>{after.left} XP</b> 더 모으면 {GRADES[after.grade + 1]}
              </>
            )}
          </p>
        </section>

        <div style={{ flex: 1, minHeight: 16 }} />
        <div className="cd-actions cd-rise" style={{ animationDelay: '1.05s' }}>
          <button ref={homeRef} type="button" className="btn" onClick={onHome}>
            홈으로
          </button>
          <button type="button" className="cd-ghost" onClick={onClose}>
            레시피 다시 보기
          </button>
        </div>
      </div>
    </div>
  )
}
