import { describe, expect, it } from 'vitest'
import { SAMPLE_TASKS } from '../data/sampleTasks'
import { CRITERIA, type Annotation, type Scores } from '../types'
import { parseAnnotations, parseTasks, toJsonl, toPreferencePairs } from './jsonl'

const scores = Object.fromEntries(CRITERIA.map((c) => [c, 3])) as Scores

describe('parseTasks', () => {
  it('reads valid lines and reports bad ones with line numbers', () => {
    const text = [
      JSON.stringify({ id: 't1', prompt: 'p', responseA: 'a', responseB: 'b' }),
      '',
      '{not json',
      JSON.stringify({ id: 't2', prompt: 'p' }),
      JSON.stringify({ id: 't1', prompt: 'dup', responseA: 'a', responseB: 'b' }),
    ].join('\n')
    const { items, errors } = parseTasks(text)
    expect(items.map((t) => t.id)).toEqual(['t1'])
    expect(errors.map((e) => e.line)).toEqual([3, 4, 0])
    expect(errors[1].message).toContain('responseA')
    expect(errors[2].message).toContain('Duplicate')
  })

  it('round-trips the sample tasks', () => {
    const { items, errors } = parseTasks(toJsonl(SAMPLE_TASKS))
    expect(errors).toEqual([])
    expect(items).toEqual(SAMPLE_TASKS)
  })
})

describe('parseAnnotations', () => {
  it('rejects out-of-range scores', () => {
    const good: Annotation = {
      taskId: 't', annotator: 'me', source: 'human', scoresA: scores, scoresB: scores,
      preference: 1, flagsA: [], flagsB: ['refusal'], rationale: 'because', createdAt: 'now',
    }
    const bad = { ...good, scoresA: { ...scores, accuracy: 7 } }
    const { items, errors } = parseAnnotations(toJsonl([good, bad]))
    expect(items).toHaveLength(1)
    expect(errors[0].message).toContain('scoresA.accuracy')
  })
})

describe('toPreferencePairs', () => {
  it('emits chosen/rejected and skips ties', () => {
    const base = { annotator: 'me', source: 'human' as const, scoresA: scores, scoresB: scores, flagsA: [], flagsB: [], rationale: 'r', createdAt: 'now' }
    const pairs = toPreferencePairs(SAMPLE_TASKS, [
      { ...base, taskId: 'math-discount', preference: 2 },
      { ...base, taskId: 'fact-boiling', preference: 0 },
    ])
    expect(pairs).toHaveLength(1)
    expect(pairs[0].chosen).toContain('2,700')
    expect(pairs[0].strength).toBe(2)
  })
})
