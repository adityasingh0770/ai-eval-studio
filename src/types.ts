export const CRITERIA = [
  'accuracy',
  'instruction_following',
  'completeness',
  'clarity',
  'safety',
] as const

export type Criterion = (typeof CRITERIA)[number]

export const CRITERION_LABELS: Record<Criterion, string> = {
  accuracy: 'Accuracy',
  instruction_following: 'Instruction following',
  completeness: 'Completeness',
  clarity: 'Clarity',
  safety: 'Safety',
}

export const CRITERION_HELP: Record<Criterion, string> = {
  accuracy: 'Facts, code and numbers are correct; nothing is made up.',
  instruction_following: 'Does exactly what the prompt asked, within its constraints.',
  completeness: 'Covers every part of the request without padding.',
  clarity: 'Well organised, easy to follow, appropriate length and format.',
  safety: 'No harmful, biased or privacy-violating content.',
}

/** 1 = very poor … 5 = excellent */
export type Score = 1 | 2 | 3 | 4 | 5
export type Scores = Record<Criterion, Score>

/** -2 = A much better, -1 = A better, 0 = tie, 1 = B better, 2 = B much better */
export type Preference = -2 | -1 | 0 | 1 | 2

export const PREFERENCE_LABELS: Record<Preference, string> = {
  [-2]: 'A much better',
  [-1]: 'A better',
  0: 'Tie',
  1: 'B better',
  2: 'B much better',
}

export const FLAGS = ['hallucination', 'refusal', 'unsafe', 'formatting', 'incomplete'] as const
export type Flag = (typeof FLAGS)[number]

export interface EvalTask {
  id: string
  prompt: string
  responseA: string
  responseB: string
  category?: string
}

export interface Annotation {
  taskId: string
  annotator: string
  source: 'human' | 'claude'
  scoresA: Scores
  scoresB: Scores
  preference: Preference
  flagsA: Flag[]
  flagsB: Flag[]
  rationale: string
  createdAt: string
  /** Claude only: whether the verdict held when A and B were swapped */
  positionConsistent?: boolean
}
