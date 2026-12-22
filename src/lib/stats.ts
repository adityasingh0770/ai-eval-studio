import { CRITERIA, type Annotation, type Criterion, type Preference } from '../types'

export type Verdict = 'A' | 'tie' | 'B'

export const verdictOf = (p: Preference): Verdict => (p < 0 ? 'A' : p > 0 ? 'B' : 'tie')

/**
 * Cohen's kappa for two raters over the same items.
 * Returns null when there are no items or when chance agreement is 1
 * (both raters used one identical label everywhere, so kappa is undefined).
 */
export function cohenKappa<T>(a: T[], b: T[]): number | null {
  if (a.length !== b.length) throw new Error('Rater label arrays must be the same length')
  const n = a.length
  if (n === 0) return null
  const labels = [...new Set([...a, ...b])]
  let observed = 0
  for (let i = 0; i < n; i++) if (a[i] === b[i]) observed++
  const po = observed / n
  let pe = 0
  for (const label of labels) {
    const pa = a.filter((x) => x === label).length / n
    const pb = b.filter((x) => x === label).length / n
    pe += pa * pb
  }
  if (pe === 1) return null
  return (po - pe) / (1 - pe)
}

/** Landis & Koch bands, the usual way kappa is described in annotation work. */
export function describeKappa(k: number | null): string {
  if (k === null) return 'undefined'
  if (k < 0) return 'worse than chance'
  if (k <= 0.2) return 'slight'
  if (k <= 0.4) return 'fair'
  if (k <= 0.6) return 'moderate'
  if (k <= 0.8) return 'substantial'
  return 'almost perfect'
}

export interface AgreementReport {
  pairedItems: number
  verdictAgreement: number | null
  kappa: number | null
  /** mean |score difference| per criterion, over both responses */
  meanAbsDiff: Record<Criterion, number | null>
  disagreements: string[]
}

/** Compares two annotators on the tasks both of them labelled. */
export function compareAnnotators(first: Annotation[], second: Annotation[]): AgreementReport {
  const secondByTask = new Map(second.map((a) => [a.taskId, a]))
  const pairs = first
    .filter((a) => secondByTask.has(a.taskId))
    .map((a) => [a, secondByTask.get(a.taskId)!] as const)

  const v1 = pairs.map(([a]) => verdictOf(a.preference))
  const v2 = pairs.map(([, b]) => verdictOf(b.preference))
  const agree = v1.filter((v, i) => v === v2[i]).length

  const meanAbsDiff = Object.fromEntries(
    CRITERIA.map((c) => {
      if (pairs.length === 0) return [c, null]
      const total = pairs.reduce(
        (sum, [a, b]) => sum + Math.abs(a.scoresA[c] - b.scoresA[c]) + Math.abs(a.scoresB[c] - b.scoresB[c]),
        0,
      )
      return [c, total / (pairs.length * 2)]
    }),
  ) as Record<Criterion, number | null>

  return {
    pairedItems: pairs.length,
    verdictAgreement: pairs.length ? agree / pairs.length : null,
    kappa: cohenKappa(v1, v2),
    meanAbsDiff,
    disagreements: pairs.filter((_, i) => v1[i] !== v2[i]).map(([a]) => a.taskId),
  }
}

export interface Summary {
  count: number
  verdicts: Record<Verdict, number>
  meanScores: { A: Record<Criterion, number | null>; B: Record<Criterion, number | null> }
  flagCounts: Record<string, number>
}

export function summarize(annotations: Annotation[]): Summary {
  const verdicts: Record<Verdict, number> = { A: 0, tie: 0, B: 0 }
  const flagCounts: Record<string, number> = {}
  for (const a of annotations) {
    verdicts[verdictOf(a.preference)]++
    for (const f of [...a.flagsA, ...a.flagsB]) flagCounts[f] = (flagCounts[f] ?? 0) + 1
  }
  const mean = (side: 'scoresA' | 'scoresB') =>
    Object.fromEntries(
      CRITERIA.map((c) => [
        c,
        annotations.length ? annotations.reduce((s, a) => s + a[side][c], 0) / annotations.length : null,
      ]),
    ) as Record<Criterion, number | null>
  return { count: annotations.length, verdicts, meanScores: { A: mean('scoresA'), B: mean('scoresB') }, flagCounts }
}
