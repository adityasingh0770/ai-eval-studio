import { describe, expect, it } from 'vitest'
import { CRITERIA, type Annotation, type Preference, type Scores } from '../types'
import { cohenKappa, compareAnnotators, describeKappa, summarize, verdictOf } from './stats'

const flat = (n: 1 | 2 | 3 | 4 | 5): Scores => Object.fromEntries(CRITERIA.map((c) => [c, n])) as Scores
const ann = (taskId: string, preference: Preference, overrides: Partial<Annotation> = {}): Annotation => ({
  taskId,
  annotator: 'x',
  source: 'human',
  scoresA: flat(4),
  scoresB: flat(2),
  preference,
  flagsA: [],
  flagsB: [],
  rationale: 'r',
  createdAt: '2026-01-01T00:00:00Z',
  ...overrides,
})

describe('cohenKappa', () => {
  it('is 1 for perfect agreement', () => {
    expect(cohenKappa(['A', 'B', 'tie', 'A'], ['A', 'B', 'tie', 'A'])).toBe(1)
  })

  it('matches a worked textbook example', () => {
    // 50 items: both yes 20, both no 15, rater1 yes/rater2 no 5, rater1 no/rater2 yes 10
    const r1 = [...Array(20).fill('y'), ...Array(5).fill('y'), ...Array(10).fill('n'), ...Array(15).fill('n')]
    const r2 = [...Array(20).fill('y'), ...Array(5).fill('n'), ...Array(10).fill('y'), ...Array(15).fill('n')]
    // po = 0.7, pe = 0.5*0.6 + 0.5*0.4 = 0.5, kappa = 0.4
    expect(cohenKappa(r1, r2)).toBeCloseTo(0.4, 10)
  })

  it('is negative when raters systematically disagree', () => {
    expect(cohenKappa(['A', 'B', 'A', 'B'], ['B', 'A', 'B', 'A'])).toBeLessThan(0)
  })

  it('returns null when undefined', () => {
    expect(cohenKappa([], [])).toBeNull()
    expect(cohenKappa(['A', 'A'], ['A', 'A'])).toBeNull()
  })

  it('rejects mismatched lengths', () => {
    expect(() => cohenKappa(['A'], [])).toThrow()
  })
})

describe('describeKappa', () => {
  it('uses Landis & Koch bands', () => {
    expect(describeKappa(0.1)).toBe('slight')
    expect(describeKappa(0.5)).toBe('moderate')
    expect(describeKappa(0.85)).toBe('almost perfect')
    expect(describeKappa(-0.2)).toBe('worse than chance')
  })
})

describe('verdictOf', () => {
  it('collapses the 5-point preference to A / tie / B', () => {
    expect([-2, -1, 0, 1, 2].map((p) => verdictOf(p as Preference))).toEqual(['A', 'A', 'tie', 'B', 'B'])
  })
})

describe('compareAnnotators', () => {
  it('pairs by task id and ignores tasks only one rater saw', () => {
    const human = [ann('t1', -2), ann('t2', 1), ann('t3', 0)]
    const claude = [ann('t1', -1, { source: 'claude', scoresA: flat(5) }), ann('t2', -1, { source: 'claude' }), ann('t9', 2)]
    const r = compareAnnotators(human, claude)
    expect(r.pairedItems).toBe(2)
    expect(r.verdictAgreement).toBe(0.5)
    expect(r.disagreements).toEqual(['t2'])
    // t1: |4-5| on A + 0 on B, t2: 0 + 0 -> 1 / (2 pairs * 2 responses)
    expect(r.meanAbsDiff.accuracy).toBeCloseTo(0.25)
  })

  it('handles no overlap', () => {
    const r = compareAnnotators([ann('a', 1)], [ann('b', 1)])
    expect(r.pairedItems).toBe(0)
    expect(r.verdictAgreement).toBeNull()
    expect(r.meanAbsDiff.clarity).toBeNull()
  })
})

describe('summarize', () => {
  it('counts verdicts, means and flags', () => {
    const s = summarize([ann('t1', -1, { flagsB: ['hallucination'] }), ann('t2', 2, { scoresA: flat(2), flagsB: ['hallucination', 'refusal'] })])
    expect(s.verdicts).toEqual({ A: 1, tie: 0, B: 1 })
    expect(s.meanScores.A.accuracy).toBe(3)
    expect(s.flagCounts).toEqual({ hallucination: 2, refusal: 1 })
  })
})
