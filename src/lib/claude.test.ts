import type Anthropic from '@anthropic-ai/sdk'
import { describe, expect, it, vi } from 'vitest'
import { SAMPLE_TASKS } from '../data/sampleTasks'
import { CRITERIA } from '../types'
import { JUDGE_MODEL, judgeTask } from './claude'

const s = (n: number) => Object.fromEntries(CRITERIA.map((c) => [c, n]))
const reply = (body: object, stop_reason = 'end_turn') => ({
  stop_reason,
  content: [{ type: 'text', text: JSON.stringify(body) }],
})

/** Fake client: returns the queued replies in order and records each request. */
function fakeClient(...replies: object[]) {
  const create = vi.fn()
  for (const r of replies) create.mockResolvedValueOnce(r)
  return { client: { beta: { messages: { create } } } as unknown as Anthropic, create }
}

const verdict = (preference: number) => ({
  scores_1: s(5), scores_2: s(2), flags_1: [], flags_2: ['hallucination'], preference, rationale: 'A is correct.',
})

describe('judgeTask', () => {
  const task = SAMPLE_TASKS[1]

  it('maps the structured verdict onto an annotation', async () => {
    const { client, create } = fakeClient(reply(verdict(-2)))
    const a = await judgeTask(client, task, { swapCheck: false })
    expect(a).toMatchObject({ taskId: task.id, source: 'claude', annotator: JUDGE_MODEL, preference: -2, flagsB: ['hallucination'] })
    expect(a.scoresA.accuracy).toBe(5)
    expect(a.positionConsistent).toBeUndefined()

    const req = create.mock.calls[0][0]
    expect(req.model).toBe('claude-opus-5-5')
    expect(req.output_config.format.type).toBe('json_schema')
    expect(req.fallbacks).toBe('default')
    expect(req.messages[0].content).toContain(task.responseA)
  })

  it('detects a verdict that flips when A and B are swapped', async () => {
    // first call prefers response 1 (= A); swapped call also prefers response 1 (now = B)
    const { client, create } = fakeClient(reply(verdict(-1)), reply(verdict(-1)))
    const a = await judgeTask(client, task, { swapCheck: true })
    expect(create).toHaveBeenCalledTimes(2)
    expect(create.mock.calls[1][0].messages[0].content.indexOf(task.responseB)).toBeLessThan(
      create.mock.calls[1][0].messages[0].content.indexOf(task.responseA),
    )
    expect(a.positionConsistent).toBe(false)
  })

  it('confirms a verdict that survives the swap', async () => {
    const { client } = fakeClient(reply(verdict(-1)), reply(verdict(2)))
    expect((await judgeTask(client, task, { swapCheck: true })).positionConsistent).toBe(true)
  })

  it('surfaces refusals and schema mismatches as errors', async () => {
    await expect(judgeTask(fakeClient(reply({}, 'refusal')).client, task, { swapCheck: false })).rejects.toThrow('declined')
    await expect(
      judgeTask(fakeClient(reply({ ...verdict(0), preference: 9 })).client, task, { swapCheck: false }),
    ).rejects.toThrow('schema')
  })
})
