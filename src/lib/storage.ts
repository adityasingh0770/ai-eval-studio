import { z } from 'zod'
import type { Annotation, EvalTask } from '../types'
import { annotationSchema, taskSchema } from './schemas'

const KEY = 'ai-eval-studio:v1'

export interface Saved {
  tasks: EvalTask[]
  annotations: Annotation[]
  annotator: string
}

const savedSchema = z.object({
  tasks: z.array(taskSchema),
  annotations: z.array(annotationSchema),
  annotator: z.string(),
})

/** Loads saved work. Corrupt or outdated data falls back to the defaults instead of crashing. */
export function load(defaults: Saved): Saved {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return defaults
    const parsed = savedSchema.safeParse(JSON.parse(raw))
    return parsed.success ? parsed.data : defaults
  } catch {
    return defaults
  }
}

export function save(data: Saved) {
  try {
    localStorage.setItem(KEY, JSON.stringify(data))
  } catch {
    // storage full or blocked: the session still works, it just will not persist
  }
}
