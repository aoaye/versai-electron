import { createHash } from 'node:crypto'
import { createReadStream, readFileSync, writeFileSync } from 'node:fs'
import { parseArgs } from 'node:util'
import { z } from 'zod'
import { LlamaCppStructuredGenerationRuntime } from '../../src/main/structuredGeneration/runtime/llamaCppRuntime'
import { StructuredGenerationError } from '../../src/shared/structuredGeneration/errors'
import {
  createTranscriptDisplayPolishInput,
  transcriptDisplayPolishTask as task
} from '../../src/shared/structuredGeneration/tasks/transcriptDisplayPolish'
import { sameWords, scoreEnglishText } from './qualityMetrics'

const fixtureSchema = z.array(
  z.object({ id: z.string().min(1), text: z.string().min(1), reference: z.string().min(1) })
)
const stagesSchema = z.object({
  runs: z.object({
    'zipformer-quality-before-qwen': z.object({
      clips: z.array(z.object({ id: z.string(), displayDeltas: z.array(z.string()) }))
    })
  })
})

async function main(): Promise<void> {
  const { values } = parseArgs({
    options: {
      model: { type: 'string' },
      out: { type: 'string' },
      stages: { type: 'string' },
      'clip-id': { type: 'string', multiple: true }
    }
  })
  if (!values.model || !values.out) throw new Error('Provide --model <gguf> --out <report.json>')
  const fixtures = fixtureSchema.parse(
    JSON.parse(readFileSync(new URL('./polish-fixtures.json', import.meta.url), 'utf8'))
  )
  if (values.stages) {
    const report = stagesSchema.parse(JSON.parse(readFileSync(values.stages, 'utf8')))
    const clips = report.runs['zipformer-quality-before-qwen'].clips
    const wanted = values['clip-id'] ?? clips.map(({ id }) => id)
    for (const id of wanted) {
      const row = clips.find((clip) => clip.id === id)
      if (!row) throw new Error(`Unknown clip ID ${id}`)
      row.displayDeltas.forEach((text, index) => {
        if (text.trim().split(/\s+/).length >= 2) {
          // A full clip reference cannot be used to score an unaligned committed delta.
          fixtures.push({ id: `${id}/${index + 1}`, text, reference: '' })
        }
      })
    }
  }

  const modelHash = createHash('sha256')
  for await (const chunk of createReadStream(values.model)) modelHash.update(chunk)
  const runtime = new LlamaCppStructuredGenerationRuntime({
    modelId: 'qwen3-1.7b',
    modelPath: values.model
  })
  try {
    const loadStart = performance.now()
    await runtime.load()
    const modelLoadMs = performance.now() - loadStart
    const rows = []
    for (const fixture of fixtures) {
      const input = createTranscriptDisplayPolishInput(fixture.text)
      const started = performance.now()
      let candidate: string | undefined
      let errors: string[] = []
      let outcome: 'changed' | 'unchanged' | 'rejected' | 'timeout' | 'error' = 'error'
      try {
        const raw = await runtime.generate({
          taskId: task.id,
          input,
          prompt: task.buildPrompt(input),
          ...task.limits
        })
        const parsed = JSON.parse(raw)
        if (typeof parsed?.polishedText === 'string') candidate = parsed.polishedText
        const result = task.validate(input, parsed)
        if (result.ok && result.value) {
          candidate = result.value.polishedText
          outcome = candidate === fixture.text ? 'unchanged' : 'changed'
        } else {
          errors = result.errors
          outcome = 'rejected'
        }
      } catch (error) {
        errors = [error instanceof Error ? error.message : String(error)]
        if (error instanceof StructuredGenerationError && error.code === 'TIMEOUT') {
          outcome = 'timeout'
        }
      }
      const elapsedMs = performance.now() - started
      const displayed = outcome === 'changed' && candidate ? candidate : fixture.text
      rows.push({
        ...fixture,
        candidate,
        displayed,
        outcome,
        errors,
        elapsedMs,
        wordsPreserved: sameWords(fixture.text, displayed),
        matchesFormattingReference:
          fixture.reference && sameWords(fixture.text, fixture.reference)
            ? displayed === fixture.reference
            : undefined,
        beforeWordError: fixture.reference
          ? scoreEnglishText(fixture.reference, fixture.text, []).wordError
          : undefined,
        displayedWordError: fixture.reference
          ? scoreEnglishText(fixture.reference, displayed, []).wordError
          : undefined
      })
    }
    writeFileSync(
      values.out,
      JSON.stringify(
        {
          modelSha256: modelHash.digest('hex'),
          runtime: runtime.runtimeVersion,
          taskVersion: task.version,
          timeoutMs: task.limits.timeoutMs,
          modelLoadMs,
          rows
        },
        null,
        2
      ) + '\n'
    )
  } finally {
    await runtime.unload()
  }
}

void main().catch((error: unknown) => {
  console.error(error)
  process.exitCode = 1
})
