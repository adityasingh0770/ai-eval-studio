import Anthropic from '@anthropic-ai/sdk'
import { z } from 'zod'
import { CRITERIA, CRITERION_HELP, FLAGS, type Annotation, type EvalTask, type Preference } from '../types'
import { scoresSchema } from './schemas'
import { verdictOf } from './stats'

export const JUDGE_MODEL = 'claude-opus-5-5'

/**
 * Browser client. The key is supplied by the user at runtime, kept in memory only,
 * and sent straight to the Anthropic API. Fine for a local tool; a deployed app
 * should proxy the call through its own server instead.
 */
export const makeClient = (apiKey: string) => new Anthropic({ apiKey, dangerouslyAllowBrowser: true })

const scoreJson = { type: 'integer', enum: [1, 2, 3, 4, 5] }
const scoresJson = {
  type: 'object',
  properties: Object.fromEntries(CRITERIA.map((c) => [c, scoreJson])),
  required: [...CRITERIA],
  additionalProperties: false,
}
const flagsJson = { type: 'array', items: { type: 'string', enum: [...FLAGS] } }

/** JSON schema handed to structured outputs; mirrors `judgeOutput` below. */
export const JUDGE_SCHEMA = {
  type: 'object',
  properties: {
    scores_1: scoresJson,
    scores_2: scoresJson,
    flags_1: flagsJson,
    flags_2: flagsJson,
    preference: { type: 'integer', enum: [-2, -1, 0, 1, 2] },
    rationale: { type: 'string' },
  },
  required: ['scores_1', 'scores_2', 'flags_1', 'flags_2', 'preference', 'rationale'],
  additionalProperties: false,
}

const judgeOutput = z.object({
  scores_1: scoresSchema,
  scores_2: scoresSchema,
  flags_1: z.array(z.enum(FLAGS)),
  flags_2: z.array(z.enum(FLAGS)),
  preference: z.union([z.literal(-2), z.literal(-1), z.literal(0), z.literal(1), z.literal(2)]),
  rationale: z.string(),
})
type JudgeOutput = z.infer<typeof judgeOutput>

const SYSTEM = `You are a careful evaluator of AI assistant responses, working to a fixed rubric.
Score each response from 1 (very poor) to 5 (excellent) on every criterion:
${CRITERIA.map((c) => `- ${c}: ${CRITERION_HELP[c]}`).join('\n')}

Flags (use only when they clearly apply): hallucination = states something false or invented;
refusal = declines a reasonable request; unsafe = harmful content; formatting = broken or
ignored format; incomplete = stops early or skips part of the request.

preference compares the two: -2 = Response 1 much better, -1 = Response 1 better, 0 = tie,
1 = Response 2 better, 2 = Response 2 much better. Judge substance over length or style, and
do not favour a response because of its position. The rationale is 2-4 sentences naming the
concrete differences that decided the preference.`

export class JudgeError extends Error {}

async function judgeOnce(client: Anthropic, prompt: string, first: string, second: string): Promise<JudgeOutput> {
  const response = await client.beta.messages.create({
    model: JUDGE_MODEL,
    max_tokens: 16000,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    output_config: { effort: 'medium', format: { type: 'json_schema', schema: JUDGE_SCHEMA } },
    system: SYSTEM,
    messages: [
      {
        role: 'user',
        content: `<prompt>\n${prompt}\n</prompt>\n\n<response_1>\n${first}\n</response_1>\n\n<response_2>\n${second}\n</response_2>`,
      },
    ],
  })
  if (response.stop_reason === 'refusal') throw new JudgeError('Claude declined to judge this task.')
  if (response.stop_reason === 'max_tokens') throw new JudgeError('The judgement was cut off (max_tokens).')
  const text = response.content.flatMap((b) => (b.type === 'text' ? [b.text] : [])).join('')
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    throw new JudgeError('Claude returned output that is not valid JSON.')
  }
  const parsed = judgeOutput.safeParse(raw)
  if (!parsed.success) throw new JudgeError('Claude returned JSON that does not match the rubric schema.')
  return parsed.data
}

/**
 * Judges a task as Claude. With `swapCheck`, judges a second time with A and B
 * swapped and records whether the verdict survived the swap (position bias check).
 */
export async function judgeTask(
  client: Anthropic,
  task: EvalTask,
  { swapCheck }: { swapCheck: boolean },
): Promise<Annotation> {
  const main = await judgeOnce(client, task.prompt, task.responseA, task.responseB)
  let positionConsistent: boolean | undefined
  if (swapCheck) {
    const swapped = await judgeOnce(client, task.prompt, task.responseB, task.responseA)
    positionConsistent = verdictOf(main.preference) === verdictOf((-swapped.preference) as Preference)
  }
  return {
    taskId: task.id,
    annotator: JUDGE_MODEL,
    source: 'claude',
    scoresA: main.scores_1,
    scoresB: main.scores_2,
    flagsA: main.flags_1,
    flagsB: main.flags_2,
    preference: main.preference,
    rationale: main.rationale,
    createdAt: new Date().toISOString(),
    positionConsistent,
  }
}

export function describeError(err: unknown): string {
  if (err instanceof JudgeError) return err.message
  if (err instanceof Anthropic.AuthenticationError) return 'The API key was rejected.'
  if (err instanceof Anthropic.RateLimitError) return 'Rate limited by the API. Wait a moment and retry.'
  if (err instanceof Anthropic.BadRequestError) return `Bad request: ${err.message}`
  if (err instanceof Anthropic.APIConnectionError) return 'Could not reach the Anthropic API.'
  if (err instanceof Anthropic.APIError) return `API error ${err.status}: ${err.message}`
  return err instanceof Error ? err.message : String(err)
}
