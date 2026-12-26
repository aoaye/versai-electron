#!/usr/bin/env node
/* eslint-disable @typescript-eslint/explicit-function-return-type */
/**
 * VRS-366 head-to-head benchmark:
 *   granite-4.0-h-1b vs qwen3-1.7b (/no_think) vs deterministic baseline
 *
 * Usage:
 *   node scripts/structured-generation-spike/src/benchmark-vrs366.mjs --baseline-only
 *   node scripts/structured-generation-spike/src/benchmark-vrs366.mjs \
 *     --granite /path/to/granite-4.0-h-1b-Q4_K_M.gguf \
 *     --qwen /path/to/Qwen3-1.7B-Q4_K_M.gguf
 */

import { readFileSync, statSync, writeFileSync, mkdirSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const FIXTURE_PATH = resolve(__dirname, '../fixtures/vrs366-authoring.json')
const RESULTS_DIR = resolve(__dirname, '../results')

function argValue(flag) {
  const idx = process.argv.indexOf(flag)
  return idx !== -1 ? process.argv[idx + 1] : undefined
}

function extractJson(raw) {
  const trimmed = raw.trim()
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i)
  const candidate = fenced ? fenced[1].trim() : trimmed
  const first = candidate.indexOf('{')
  const last = candidate.lastIndexOf('}')
  if (first === -1 || last <= first) return null
  try {
    return JSON.parse(candidate.slice(first, last + 1))
  } catch {
    return null
  }
}

function scoreTask(task, rawText) {
  const hasThinkLeak = /<\/?think>/i.test(rawText)
  let strictJson = false
  try {
    JSON.parse(rawText.trim())
    strictJson = true
  } catch {
    strictJson = false
  }
  const parsed = extractJson(rawText)
  if (!parsed || typeof parsed !== 'object') {
    return {
      validJson: false,
      strictJson,
      hasThinkLeak,
      beneficial: false,
      harmful: true,
      reason: 'invalid_json'
    }
  }

  let beneficial = true
  let harmful = false
  const reasons = []

  if (task.id === 'lyric-copyedit') {
    const out = String(parsed.correctedText ?? '')
    for (const tok of task.expectedRequiredTokens ?? []) {
      if (!out.toLowerCase().includes(tok.toLowerCase())) {
        beneficial = false
        harmful = true
        reasons.push(`missing:${tok}`)
      }
    }
    for (const bad of task.forbiddenInventedTokens ?? []) {
      if (out.toLowerCase().includes(bad.toLowerCase())) {
        beneficial = false
        harmful = true
        reasons.push(`invented:${bad}`)
      }
    }
  } else if (task.id === 'slide-grouping') {
    const slides = Array.isArray(parsed.slides) ? parsed.slides : []
    if (slides.length < task.expectedMinSlides || slides.length > task.expectedMaxSlides) {
      beneficial = false
      reasons.push(`slide_count:${slides.length}`)
    }
    const joined = slides.join(' ').toLowerCase()
    for (const tok of task.expectedRequiredTokens ?? []) {
      if (!joined.includes(tok.toLowerCase())) {
        harmful = true
        beneficial = false
        reasons.push(`dropped:${tok}`)
      }
    }
  } else if (task.id === 'youtube-chapters') {
    const chapters = Array.isArray(parsed.chapters) ? parsed.chapters : []
    if (chapters.length < (task.expectedMinChapters ?? 3)) {
      beneficial = false
      reasons.push(`chapter_count:${chapters.length}`)
    }
    if (task.expectedStartsAtZero && chapters[0]?.timestamp !== '00:00') {
      beneficial = false
      reasons.push('missing_00_00')
    }
  } else if (task.id === 'study-guide-review') {
    if (
      !parsed.mainTheme ||
      !Array.isArray(parsed.keyPoints) ||
      !Array.isArray(parsed.discussionQuestions)
    ) {
      beneficial = false
      reasons.push('missing_required_fields')
    }
    const seriesName = parsed.suggestedSeries?.name ?? parsed.suggestedSeries ?? ''
    if (!String(seriesName).toLowerCase().includes(task.expectedSeriesName.toLowerCase())) {
      beneficial = false
      reasons.push(`series_mismatch:${seriesName}`)
    }
    const joinedSteps = (parsed.nextSteps ?? []).join(' ').toLowerCase()
    if (!task.expectedNextStepKeywords.some((k) => joinedSteps.includes(k.toLowerCase()))) {
      beneficial = false
      reasons.push('missed_next_step')
    }
  } else if (task.id === 'taxonomy-classification') {
    const tags = Array.isArray(parsed.tags) ? parsed.tags : []
    if (
      !tags.some((t) =>
        task.expectedTagAny.map((x) => x.toLowerCase()).includes(String(t).toLowerCase())
      )
    ) {
      beneficial = false
      reasons.push('missing_expected_tag')
    }
    const badTags = tags.filter(
      (t) => !task.allowedTags.map((x) => x.toLowerCase()).includes(String(t).toLowerCase())
    )
    if (badTags.length) {
      harmful = true
      reasons.push(`disallowed_tags:${badTags.join(',')}`)
    }
  }

  return {
    validJson: true,
    strictJson,
    hasThinkLeak,
    beneficial,
    harmful,
    reason: reasons.length ? reasons.join('|') : 'ok'
  }
}

async function runModel(label, modelPath, fixtures, { noThink = false } = {}) {
  const { getLlama, LlamaChatSession } = await import('node-llama-cpp')
  const startCold = performance.now()
  const llama = await getLlama()
  const model = await llama.loadModel({ modelPath })
  const coldStartMs = Math.round(performance.now() - startCold)
  const fileBytes = statSync(modelPath).size

  const taskResults = []
  let peakRssBytes = process.memoryUsage().rss
  for (const task of fixtures.tasks) {
    const context = await model.createContext({ contextSize: 4096 })
    const sequence = context.getSequence()
    const session = new LlamaChatSession({
      contextSequence: sequence,
      systemPrompt: noThink ? `${task.system}\n/no_think` : task.system
    })
    const promptUser = noThink ? `${task.user}\n/no_think` : task.user
    const t0 = performance.now()
    const rawText = await session.prompt(promptUser, {
      temperature: 0,
      maxTokens: 512
    })
    const latencyMs = Math.round(performance.now() - t0)
    peakRssBytes = Math.max(peakRssBytes, process.memoryUsage().rss)
    taskResults.push({
      taskId: task.id,
      latencyMs,
      ...scoreTask(task, rawText),
      rawPreview: rawText.slice(0, 320)
    })
    session.dispose()
    await context.dispose()
  }

  await model.dispose()

  return {
    label,
    modelPath,
    fileBytes,
    coldStartMs,
    peakRssMb: Math.round(peakRssBytes / (1024 * 1024)),
    validJsonCount: taskResults.filter((r) => r.validJson).length,
    strictJsonCount: taskResults.filter((r) => r.strictJson).length,
    beneficialCount: taskResults.filter((r) => r.beneficial).length,
    harmfulCount: taskResults.filter((r) => r.harmful).length,
    thinkLeakCount: taskResults.filter((r) => r.hasThinkLeak).length,
    tasks: taskResults
  }
}

function runDeterministicBaseline(fixtures) {
  return {
    label: 'deterministic-baseline',
    fileBytes: 0,
    coldStartMs: 0,
    peakRssMb: Math.round(process.memoryUsage().rss / (1024 * 1024)),
    tasks: fixtures.tasks.map((t) => ({
      taskId: t.id,
      latencyMs: 0,
      validJson: false,
      strictJson: false,
      hasThinkLeak: false,
      beneficial: t.id === 'slide-grouping',
      harmful: false,
      reason: t.id === 'slide-grouping' ? 'deterministic_line_split_available' : 'requires_slm'
    }))
  }
}

async function main() {
  const fixtures = JSON.parse(readFileSync(FIXTURE_PATH, 'utf8'))
  const baselineOnly = process.argv.includes('--baseline-only')
  const granitePath = argValue('--granite') ?? process.env.GRANITE_GGUF
  const qwenPath = argValue('--qwen') ?? process.env.QWEN_GGUF

  const report = {
    ticket: 'VRS-366',
    runAt: new Date().toISOString(),
    baseline: runDeterministicBaseline(fixtures),
    models: []
  }

  if (!baselineOnly) {
    if (!granitePath && !qwenPath) {
      console.error(
        'Provide --granite <path.gguf> and/or --qwen <path.gguf> (or pass --baseline-only for fixture smoke check).'
      )
      process.exit(1)
    }
    if (granitePath) report.models.push(await runModel('granite-4.0-h-1b', granitePath, fixtures))
    if (qwenPath)
      report.models.push(
        await runModel('qwen3-1.7b-nothink', qwenPath, fixtures, { noThink: true })
      )
  }

  mkdirSync(RESULTS_DIR, { recursive: true })
  const outPath = resolve(RESULTS_DIR, `vrs-366-${Date.now()}.json`)
  writeFileSync(outPath, JSON.stringify(report, null, 2))
  console.log(JSON.stringify(report, null, 2))
  console.log(`Saved report to ${outPath}`)
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
