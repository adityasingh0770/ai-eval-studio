import { useEffect, useMemo, useState } from 'react'
import './App.css'
import { AnnotateView } from './components/AnnotateView'
import { ResultsView } from './components/ResultsView'
import { SAMPLE_TASKS } from './data/sampleTasks'
import { parseTasks } from './lib/jsonl'
import { load, save, type Saved } from './lib/storage'
import type { Annotation } from './types'

type Tab = 'annotate' | 'results' | 'settings'
const DEFAULTS: Saved = { tasks: SAMPLE_TASKS, annotations: [], annotator: 'annotator-1' }

export default function App() {
  const [data, setData] = useState<Saved>(() => load(DEFAULTS))
  const [tab, setTab] = useState<Tab>('annotate')
  const [currentId, setCurrentId] = useState(data.tasks[0]?.id ?? '')
  // the key lives in memory only and is never written to storage
  const [apiKey, setApiKey] = useState('')
  const [swapCheck, setSwapCheck] = useState(true)
  const [judging, setJudging] = useState(false)
  const [judgeError, setJudgeError] = useState<string | null>(null)
  const [importMsg, setImportMsg] = useState<string | null>(null)

  useEffect(() => save(data), [data])

  const latest = (taskId: string, source: Annotation['source'], annotator?: string) =>
    data.annotations
      .filter((a) => a.taskId === taskId && a.source === source && (!annotator || a.annotator === annotator))
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
      .at(-1)

  const task = data.tasks.find((t) => t.id === currentId) ?? data.tasks[0]
  const mine = task ? latest(task.id, 'human', data.annotator) : undefined
  const claude = task ? latest(task.id, 'claude') : undefined
  const doneIds = useMemo(
    () => new Set(data.annotations.filter((a) => a.source === 'human' && a.annotator === data.annotator).map((a) => a.taskId)),
    [data.annotations, data.annotator],
  )

  const addAnnotations = (items: Annotation[]) => setData((d) => ({ ...d, annotations: [...d.annotations, ...items] }))

  const onSave = (a: Annotation) => {
    const firstTime = !mine
    addAnnotations([a])
    if (!firstTime) return
    const idx = data.tasks.findIndex((t) => t.id === a.taskId)
    const next = [...data.tasks.slice(idx + 1), ...data.tasks.slice(0, idx)].find((t) => !doneIds.has(t.id))
    if (next) setCurrentId(next.id)
  }

  const onJudge = async () => {
    if (!task || !apiKey) return
    setJudging(true)
    setJudgeError(null)
    try {
      // the SDK is loaded on first use so annotating without a key stays lightweight
      const claudeLib = await import('./lib/claude')
      try {
        addAnnotations([await claudeLib.judgeTask(claudeLib.makeClient(apiKey), task, { swapCheck })])
      } catch (err) {
        setJudgeError(claudeLib.describeError(err))
      }
    } catch {
      setJudgeError('Could not load the Claude client.')
    } finally {
      setJudging(false)
    }
  }

  const importTasks = async (file: File) => {
    const { items, errors } = parseTasks(await file.text())
    if (items.length) {
      setData((d) => ({ ...d, tasks: items }))
      setCurrentId(items[0].id)
    }
    setImportMsg(
      `Loaded ${items.length} task(s)${errors.length ? `; ${errors.length} problem(s), first: line ${errors[0].line} ${errors[0].message}` : ''}.`,
    )
  }

  return (
    <div className="app">
      <header>
        <h1>AI Eval Studio</h1>
        <nav>
          {(['annotate', 'results', 'settings'] as Tab[]).map((t) => (
            <button key={t} type="button" className={tab === t ? 'on' : ''} onClick={() => setTab(t)}>
              {t[0].toUpperCase() + t.slice(1)}
            </button>
          ))}
        </nav>
        <span className="who">Annotator: {data.annotator}</span>
      </header>

      {tab === 'annotate' && task && (
        <div className="layout">
          <aside>
            <div className="eyebrow">
              {doneIds.size}/{data.tasks.length} done
            </div>
            <ol>
              {data.tasks.map((t) => (
                <li key={t.id}>
                  <button type="button" className={t.id === task.id ? 'on' : ''} onClick={() => { setCurrentId(t.id); setJudgeError(null) }}>
                    <span className={doneIds.has(t.id) ? 'dot done' : 'dot'} aria-label={doneIds.has(t.id) ? 'done' : 'to do'} />
                    {t.id}
                  </button>
                </li>
              ))}
            </ol>
          </aside>
          <AnnotateView
            key={`${task.id}:${mine?.createdAt ?? 'new'}`}
            task={task}
            existing={mine}
            claude={claude}
            annotator={data.annotator}
            canJudge={apiKey.length > 0}
            judging={judging}
            judgeError={judgeError}
            onSave={onSave}
            onJudge={onJudge}
          />
        </div>
      )}

      {tab === 'results' && (
        <ResultsView tasks={data.tasks} annotations={data.annotations} onImportAnnotations={addAnnotations} />
      )}

      {tab === 'settings' && (
        <div className="settings">
          <section className="card">
            <h3>You</h3>
            <label>
              Annotator name
              <input value={data.annotator} onChange={(e) => setData((d) => ({ ...d, annotator: e.target.value || 'annotator-1' }))} />
            </label>
          </section>
          <section className="card">
            <h3>Claude as judge</h3>
            <label>
              Anthropic API key (kept in memory for this tab only)
              <input type="password" autoComplete="off" value={apiKey} onChange={(e) => setApiKey(e.target.value.trim())} placeholder="sk-ant-…" />
            </label>
            <label className="inline">
              <input type="checkbox" checked={swapCheck} onChange={(e) => setSwapCheck(e.target.checked)} />
              Position-bias check: judge each task twice with A and B swapped (2 API calls)
            </label>
          </section>
          <section className="card">
            <h3>Tasks</h3>
            <p className="hint">
              JSONL, one task per line: {'{"id": "...", "prompt": "...", "responseA": "...", "responseB": "...", "category": "..."}'}
            </p>
            <div className="row">
              <label className="file">
                Load tasks file
                <input type="file" accept=".jsonl,.json,.txt" onChange={(e) => e.target.files?.[0] && importTasks(e.target.files[0])} />
              </label>
              <button type="button" onClick={() => { setData((d) => ({ ...d, tasks: SAMPLE_TASKS })); setCurrentId(SAMPLE_TASKS[0].id) }}>
                Use sample tasks
              </button>
              <button
                type="button"
                className="danger"
                onClick={() => window.confirm('Delete all annotations in this browser?') && setData((d) => ({ ...d, annotations: [] }))}
              >
                Clear annotations
              </button>
            </div>
            {importMsg && <p className="hint">{importMsg}</p>}
          </section>
        </div>
      )}
    </div>
  )
}
