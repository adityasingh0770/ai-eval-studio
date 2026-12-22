import { useState } from 'react'
import {
  CRITERIA,
  CRITERION_HELP,
  CRITERION_LABELS,
  FLAGS,
  PREFERENCE_LABELS,
  type Annotation,
  type EvalTask,
  type Flag,
  type Preference,
  type Score,
  type Scores,
} from '../types'

const MIN_RATIONALE = 30
const PREFS: Preference[] = [-2, -1, 0, 1, 2]
const blankScores = (): Partial<Scores> => ({})

interface Props {
  task: EvalTask
  existing?: Annotation
  claude?: Annotation
  annotator: string
  canJudge: boolean
  judging: boolean
  judgeError: string | null
  onSave: (a: Annotation) => void
  onJudge: () => void
}

export function AnnotateView({ task, existing, claude, annotator, canJudge, judging, judgeError, onSave, onJudge }: Props) {
  const [scoresA, setScoresA] = useState<Partial<Scores>>(existing?.scoresA ?? blankScores())
  const [scoresB, setScoresB] = useState<Partial<Scores>>(existing?.scoresB ?? blankScores())
  const [preference, setPreference] = useState<Preference | null>(existing?.preference ?? null)
  const [flagsA, setFlagsA] = useState<Flag[]>(existing?.flagsA ?? [])
  const [flagsB, setFlagsB] = useState<Flag[]>(existing?.flagsB ?? [])
  const [rationale, setRationale] = useState(existing?.rationale ?? '')
  // The parent keys this component by task, so the form resets when the task changes.

  const missing: string[] = []
  if (CRITERIA.some((c) => scoresA[c] === undefined)) missing.push('all scores for A')
  if (CRITERIA.some((c) => scoresB[c] === undefined)) missing.push('all scores for B')
  if (preference === null) missing.push('a preference')
  if (rationale.trim().length < MIN_RATIONALE) missing.push(`a rationale of ${MIN_RATIONALE}+ characters`)

  const submit = () => {
    if (missing.length || preference === null) return
    onSave({
      taskId: task.id,
      annotator,
      source: 'human',
      scoresA: scoresA as Scores,
      scoresB: scoresB as Scores,
      preference,
      flagsA,
      flagsB,
      rationale: rationale.trim(),
      createdAt: new Date().toISOString(),
    })
  }

  return (
    <div className="annotate" onKeyDown={(e) => e.key === 'Enter' && (e.ctrlKey || e.metaKey) && submit()}>
      <section className="card prompt">
        <div className="eyebrow">{task.category ?? 'task'} · {task.id}</div>
        <p>{task.prompt}</p>
      </section>

      <div className="responses">
        {(['A', 'B'] as const).map((side) => {
          const scores = side === 'A' ? scoresA : scoresB
          const setScores = side === 'A' ? setScoresA : setScoresB
          const flags = side === 'A' ? flagsA : flagsB
          const setFlags = side === 'A' ? setFlagsA : setFlagsB
          return (
            <section className="card response" key={side}>
              <h3>Response {side}</h3>
              <pre className="response-text">{side === 'A' ? task.responseA : task.responseB}</pre>
              <table className="rubric">
                <tbody>
                  {CRITERIA.map((c) => (
                    <tr key={c}>
                      <th title={CRITERION_HELP[c]}>{CRITERION_LABELS[c]}</th>
                      <td>
                        <div className="scale" role="radiogroup" aria-label={`${CRITERION_LABELS[c]} for response ${side}`}>
                          {([1, 2, 3, 4, 5] as Score[]).map((n) => (
                            <button
                              key={n}
                              type="button"
                              role="radio"
                              aria-checked={scores[c] === n}
                              className={scores[c] === n ? 'on' : ''}
                              onClick={() => setScores((prev) => ({ ...prev, [c]: n }))}
                            >
                              {n}
                            </button>
                          ))}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="flags">
                {FLAGS.map((f) => (
                  <label key={f}>
                    <input
                      type="checkbox"
                      checked={flags.includes(f)}
                      onChange={(e) => {
                        const on = e.target.checked
                        setFlags((prev) => (on ? [...prev, f] : prev.filter((x) => x !== f)))
                      }}
                    />
                    {f}
                  </label>
                ))}
              </div>
            </section>
          )
        })}
      </div>

      <section className="card verdict">
        <h3>Which response is better overall?</h3>
        <div className="prefs" role="radiogroup" aria-label="Preference">
          {PREFS.map((p) => (
            <button
              key={p}
              type="button"
              role="radio"
              aria-checked={preference === p}
              className={preference === p ? 'on' : ''}
              onClick={() => setPreference(p)}
            >
              {PREFERENCE_LABELS[p]}
            </button>
          ))}
        </div>
        <label className="rationale">
          Rationale: name the concrete differences that decided it
          <textarea value={rationale} onChange={(e) => setRationale(e.target.value)} rows={4} />
          <span className="hint">{rationale.trim().length}/{MIN_RATIONALE} characters minimum</span>
        </label>
        <div className="actions">
          <button className="primary" type="button" disabled={missing.length > 0} onClick={submit}>
            {existing ? 'Update annotation' : 'Save & next'} <kbd>Ctrl+Enter</kbd>
          </button>
          {missing.length > 0 && <span className="hint">Still needed: {missing.join(', ')}</span>}
        </div>
      </section>

      <section className="card judge">
        <h3>Claude as judge</h3>
        {!existing ? (
          <p className="hint">Save your own annotation first, so Claude's verdict cannot anchor yours.</p>
        ) : !canJudge ? (
          <p className="hint">Add an Anthropic API key in Settings to compare your judgement with Claude's.</p>
        ) : (
          <button type="button" onClick={onJudge} disabled={judging}>
            {judging ? 'Judging…' : claude ? 'Judge again' : 'Ask Claude to judge'}
          </button>
        )}
        {judgeError && <p className="error">{judgeError}</p>}
        {existing && claude && <JudgeComparison human={existing} claude={claude} />}
      </section>
    </div>
  )
}

function JudgeComparison({ human, claude }: { human: Annotation; claude: Annotation }) {
  return (
    <div className="comparison">
      <table>
        <thead>
          <tr>
            <th />
            <th colSpan={2}>You</th>
            <th colSpan={2}>Claude</th>
          </tr>
          <tr>
            <th />
            <th>A</th>
            <th>B</th>
            <th>A</th>
            <th>B</th>
          </tr>
        </thead>
        <tbody>
          {CRITERIA.map((c) => (
            <tr key={c}>
              <th>{CRITERION_LABELS[c]}</th>
              <td>{human.scoresA[c]}</td>
              <td>{human.scoresB[c]}</td>
              <td className={claude.scoresA[c] !== human.scoresA[c] ? 'diff' : ''}>{claude.scoresA[c]}</td>
              <td className={claude.scoresB[c] !== human.scoresB[c] ? 'diff' : ''}>{claude.scoresB[c]}</td>
            </tr>
          ))}
          <tr>
            <th>Preference</th>
            <td colSpan={2}>{PREFERENCE_LABELS[human.preference]}</td>
            <td colSpan={2} className={Math.sign(human.preference) !== Math.sign(claude.preference) ? 'diff' : ''}>
              {PREFERENCE_LABELS[claude.preference]}
            </td>
          </tr>
        </tbody>
      </table>
      <p>
        <strong>Claude's rationale:</strong> {claude.rationale}
      </p>
      {claude.positionConsistent !== undefined && (
        <p className={claude.positionConsistent ? 'ok' : 'error'}>
          Position check: {claude.positionConsistent ? 'same verdict with A and B swapped' : 'verdict changed when A and B were swapped (position bias)'}
        </p>
      )}
    </div>
  )
}
