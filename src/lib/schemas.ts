import { z } from 'zod'
import { CRITERIA, FLAGS } from '../types'

const score = z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(5)])
const preference = z.union([z.literal(-2), z.literal(-1), z.literal(0), z.literal(1), z.literal(2)])

export const scoresSchema = z.object(
  Object.fromEntries(CRITERIA.map((c) => [c, score])) as Record<(typeof CRITERIA)[number], typeof score>,
)

export const taskSchema = z.object({
  id: z.string().min(1),
  prompt: z.string().min(1),
  responseA: z.string(),
  responseB: z.string(),
  category: z.string().optional(),
})

export const annotationSchema = z.object({
  taskId: z.string().min(1),
  annotator: z.string().min(1),
  source: z.enum(['human', 'claude']),
  scoresA: scoresSchema,
  scoresB: scoresSchema,
  preference,
  flagsA: z.array(z.enum(FLAGS)),
  flagsB: z.array(z.enum(FLAGS)),
  rationale: z.string(),
  createdAt: z.string(),
  positionConsistent: z.boolean().optional(),
})
