import type { ZodType } from 'zod'
import type { Annotation, EvalTask } from '../types'
import { annotationSchema, taskSchema } from './schemas'

export interface ParseResult<T> {
  items: T[]
  errors: { line: number; message: string }[]
}

/** Parses JSONL (one JSON object per line). Bad lines are reported, not fatal. */
export function parseJsonl<T>(text: string, schema: ZodType<T>): ParseResult<T> {
  const items: T[] = []
  const errors: ParseResult<T>['errors'] = []
  text.split(/\r?\n/).forEach((raw, i) => {
    const line = raw.trim()
    if (!line) return
    let value: unknown
    try {
      value = JSON.parse(line)
    } catch {
      errors.push({ line: i + 1, message: 'Not valid JSON' })
      return
    }
    const parsed = schema.safeParse(value)
    if (parsed.success) items.push(parsed.data)
    else {
      const issue = parsed.error.issues[0]
      errors.push({ line: i + 1, message: `${issue.path.join('.') || 'object'}: ${issue.message}` })
    }
  })
  return { items, errors }
}

export const parseTasks = (text: string): ParseResult<EvalTask> => {
  const result = parseJsonl(text, taskSchema)
  const seen = new Set<string>()
  const unique: EvalTask[] = []
  for (const t of result.items) {
    if (seen.has(t.id)) result.errors.push({ line: 0, message: `Duplicate task id "${t.id}" skipped` })
    else {
      seen.add(t.id)
      unique.push(t)
    }
  }
  return { items: unique, errors: result.errors }
}

export const parseAnnotations = (text: string): ParseResult<Annotation> =>
  parseJsonl(text, annotationSchema)

export const toJsonl = (rows: object[]): string => rows.map((r) => JSON.stringify(r)).join('\n') + '\n'

/** Pairwise-preference records in the common RLHF "chosen / rejected" shape. Ties are skipped. */
export function toPreferencePairs(tasks: EvalTask[], annotations: Annotation[]) {
  const byId = new Map(tasks.map((t) => [t.id, t]))
  return annotations
    .filter((a) => a.preference !== 0 && byId.has(a.taskId))
    .map((a) => {
      const t = byId.get(a.taskId)!
      const aWins = a.preference < 0
      return {
        task_id: t.id,
        prompt: t.prompt,
        chosen: aWins ? t.responseA : t.responseB,
        rejected: aWins ? t.responseB : t.responseA,
        strength: Math.abs(a.preference),
        annotator: a.annotator,
        source: a.source,
        rationale: a.rationale,
      }
    })
}

export function download(filename: string, content: string) {
  const url = URL.createObjectURL(new Blob([content], { type: 'application/jsonl' }))
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  URL.revokeObjectURL(url)
}
