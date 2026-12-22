# AI Eval Studio

A React + TypeScript tool for human evaluation of LLM responses, the kind of work done in
RLHF and model-evaluation pipelines. You compare two responses to the same prompt, score
each on a fixed rubric, record a pairwise preference with a written rationale, and export
the results as training-ready JSONL. Claude can act as a second rater, and the app measures
how far your judgement and Claude's agree.

## Features

- **Rubric annotation**: five criteria (accuracy, instruction following, completeness,
  clarity, safety) scored 1-5 for each response, issue flags (hallucination, refusal,
  unsafe, formatting, incomplete), a 5-point preference and a required rationale.
- **Anti-anchoring**: Claude's verdict stays hidden until you have saved your own.
- **Claude as judge**: structured outputs against a JSON schema, validated with Zod;
  optional **position-bias check** that re-judges with A and B swapped and reports whether
  the verdict held.
- **Agreement metrics**: verdict agreement, **Cohen's kappa** with Landis & Koch bands, and
  mean absolute score difference per criterion, between any two raters (you, Claude, or an
  imported annotator file).
- **Export**: raw annotations (JSONL) and **chosen / rejected preference pairs** in the
  common RLHF shape.
- **Import**: task files and other annotators' work as JSONL; bad lines are reported with
  line numbers instead of failing the whole file.
- Work is saved in the browser (localStorage). The API key is kept in memory only.

## Run it

```bash
npm install
npm run dev      # http://localhost:5173
npm test         # Vitest unit tests
npm run build
```

Six sample tasks load by default. Load your own in **Settings** as JSONL, one task per line:

```json
{"id": "q1", "prompt": "…", "responseA": "…", "responseB": "…", "category": "coding"}
```

To use Claude as a judge, paste an Anthropic API key in **Settings**. It calls
`claude-opus-5-5` directly from the browser, which suits a local tool; a deployed version
should route the call through its own server so the key never reaches the client.

## Project layout

| Path | What it does |
|---|---|
| `src/lib/stats.ts` | Cohen's kappa, agreement report, summaries |
| `src/lib/claude.ts` | Claude judge: prompt, JSON schema, swap check, error mapping |
| `src/lib/jsonl.ts` | JSONL parsing with per-line errors, preference-pair export |
| `src/lib/schemas.ts` | Zod schemas shared by import, storage and the judge |
| `src/components/` | Annotate and Results screens |
