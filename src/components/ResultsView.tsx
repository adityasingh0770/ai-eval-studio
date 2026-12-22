import { useMemo, useState } from 'react'
import { CRITERIA, CRITERION_LABELS, type Annotation, type EvalTask } from '../types'
import { download, parseAnnotations, toJsonl, toPreferencePairs } from '../lib/jsonl'
import { compareAnnotators, describeKappa, summarize } from '../lib/stats'

interface Props {
  tasks: EvalTask[]
  annotations: Annotation[]
  onImportAnnotations: (a: Annotation[]) => void
}

const fmt = (n: number | null, digits = 2) => (n === null ? 'n/a' : n.toFixed(digits))
const pct = (n: number | null) => (n === null ? 'n/a' : `${Math.round(n * 100)}%`)
const raterKey = (a: Annotation) => `${a.source}:${a.annotator}`

export function ResultsView({ tasks, annotations, onImportAnnotations }: Props) {
  const [importMsg, setImportMsg] = useState<string | null>(null)

  // latest annotation per (rater, task)
  const byRater = useMemo(() => {
    const map = new Map<string, Map<string, Annotation>>()
    for (const a of annotations) {
      const k = raterKey(a)
      if (!map.has(k)) map.set(k, new Map())
      const prev = map.get(k)!.get(a.taskId)
      if (!prev || prev.createdAt <= a.createdAt) map.get(k)!.set(a.taskId, a)
    }
    return new Map([...map].map(([k, m]) => [k, [...m.values()]]))
  }, [annotations])

  const raters = [...byRater.keys()]
  const [first, setFirst] = useState(raters.find((r) => r.startsWith('human:')) ?? raters[0] ?? '')
  const [second, setSecond] = useState(raters.find((r) => r.startsWith('claude:')) ?? raters[1] ?? '')

  const report = first && second && first !== second ? compareAnnotators(byRater.get(first) ?? [], byRater.get(second) ?? []) : null
  const latest = [...byRater.values()].flat()
  const humanSummary = summarize(latest.filter((a) => a.source === 'human'))
  const swapChecked = latest.filter((a) => a.source === 'claude' && a.positionConsistent !== undefined)

  const importFile = async (file: File) => {
    const { items, errors } = parseAnnotations(await file.text())
    onImportAnnotations(items)
    setImportMsg(`Imported ${items.length} annotation(s)${errors.length ? `; ${errors.length} line(s) skipped (first: line ${errors[0].line}, ${errors[0].message})` : ''}.`)
  }

  return (
    <div className="results">
      <section className="card">
        <h3>Progress</h3>
        <p>
          {humanSummary.count} of {tasks.length} tasks annotated by a human ·{' '}
          {latest.filter((a) => a.source === 'claude').length} judged by Claude
        </p>
        {humanSummary.count > 0 && (
          <>
            <p>
              Human verdicts: A preferred {humanSummary.verdicts.A}, tie {humanSummary.verdicts.tie}, B preferred{' '}
              {humanSummary.verdicts.B}
            </p>
            <table>
              <thead>
                <tr>
                  <th>Mean human score</th>
                  {CRITERIA.map((c) => (
                    <th key={c}>{CRITERION_LABELS[c]}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {(['A', 'B'] as const).map((side) => (
                  <tr key={side}>
                    <th>Response {side}</th>
                    {CRITERIA.map((c) => (
                      <td key={c}>{fmt(humanSummary.meanScores[side][c], 1)}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
            {Object.keys(humanSummary.flagCounts).length > 0 && (
              <p>
                Flags raised:{' '}
                {Object.entries(humanSummary.flagCounts)
                  .map(([f, n]) => `${f} ×${n}`)
                  .join(', ')}
              </p>
            )}
          </>
        )}
      </section>

      <section className="card">
        <h3>Agreement between two raters</h3>
        {raters.length < 2 ? (
          <p className="hint">
            Needs two raters: ask Claude to judge some tasks, or import another annotator's JSONL below.
          </p>
        ) : (
          <>
            <div className="row">
              <select value={first} onChange={(e) => setFirst(e.target.value)} aria-label="First rater">
                {raters.map((r) => (
                  <option key={r}>{r}</option>
                ))}
              </select>
              <span>vs</span>
              <select value={second} onChange={(e) => setSecond(e.target.value)} aria-label="Second rater">
                {raters.map((r) => (
                  <option key={r}>{r}</option>
                ))}
              </select>
            </div>
            {report && (
              <>
                <div className="stats">
                  <div>
                    <b>{report.pairedItems}</b>
                    <span>tasks rated by both</span>
                  </div>
                  <div>
                    <b>{pct(report.verdictAgreement)}</b>
                    <span>same verdict (A / tie / B)</span>
                  </div>
                  <div>
                    <b>{fmt(report.kappa)}</b>
                    <span>Cohen's κ ({describeKappa(report.kappa)})</span>
                  </div>
                </div>
                <table>
                  <thead>
                    <tr>
                      <th>Mean |score difference|</th>
                      {CRITERIA.map((c) => (
                        <th key={c}>{CRITERION_LABELS[c]}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <th>points (1-5 scale)</th>
                      {CRITERIA.map((c) => (
                        <td key={c}>{fmt(report.meanAbsDiff[c])}</td>
                      ))}
                    </tr>
                  </tbody>
                </table>
                {report.disagreements.length > 0 && <p>Verdicts differ on: {report.disagreements.join(', ')}</p>}
              </>
            )}
          </>
        )}
        {swapChecked.length > 0 && (
          <p>
            Claude position-bias check: {swapChecked.filter((a) => a.positionConsistent).length} of {swapChecked.length}{' '}
            verdicts held when A and B were swapped.
          </p>
        )}
      </section>

      <section className="card">
        <h3>Export &amp; import</h3>
        <div className="row">
          <button type="button" disabled={!annotations.length} onClick={() => download('annotations.jsonl', toJsonl(annotations))}>
            Annotations (JSONL)
          </button>
          <button
            type="button"
            disabled={!annotations.length}
            onClick={() => download('preference_pairs.jsonl', toJsonl(toPreferencePairs(tasks, latest)))}
          >
            Preference pairs (chosen / rejected)
          </button>
          <label className="file">
            Import annotations
            <input type="file" accept=".jsonl,.json,.txt" onChange={(e) => e.target.files?.[0] && importFile(e.target.files[0])} />
          </label>
        </div>
        {importMsg && <p className="hint">{importMsg}</p>}
      </section>
    </div>
  )
}
