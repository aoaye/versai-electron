import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs'
import { dirname, isAbsolute, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { tmpdir } from 'node:os'
import {
  emptyReadiness,
  emptyWerBreakdown,
  parseSpikeConfig,
  type SpikeConfig,
  type SpikeMetrics,
  type TaggedReference
} from './schema'
import { runHarness } from './harness'
import { runTwoTier } from './twoTier'
import { synthesizeSermonShapedPcm, writeWavFile } from './wav'
import { spawnRestricted } from './hardware'
import { buildPlatformTable } from './platformTable'
import { compareContextAb } from './wer'

const spikeRoot = join(dirname(fileURLToPath(import.meta.url)), '..')
const repoRoot = join(spikeRoot, '../..')
const selfPath = fileURLToPath(import.meta.url)
const tsxCli = join(spikeRoot, 'node_modules/tsx/dist/cli.mjs')

function resolveExisting(p: string): string {
  if (isAbsolute(p) && existsSync(p)) return p
  const fromRepo = join(repoRoot, p)
  if (existsSync(fromRepo)) return fromRepo
  const fromSpike = join(spikeRoot, p)
  if (existsSync(fromSpike)) return fromSpike
  return p
}

function arg(name: string, fallback?: string): string | undefined {
  const idx = process.argv.indexOf(name)
  if (idx >= 0 && process.argv[idx + 1]) return process.argv[idx + 1]
  return fallback
}

function ensureFixtures(): { synthetic: string; speech: string } {
  const synthetic = join(spikeRoot, 'fixtures/synthetic/sermon-shaped-12s.wav')
  if (!existsSync(synthetic)) {
    mkdirSync(dirname(synthetic), { recursive: true })
    writeWavFile(synthetic, synthesizeSermonShapedPcm(12_000))
  }
  const speech = join(spikeRoot, 'fixtures/speech/jfk.wav')
  return { synthetic, speech }
}

function resolveAudio(config: SpikeConfig, fixtures: { synthetic: string; speech: string }): void {
  if (!existsSync(config.audioPath)) {
    config.audioPath = resolveExisting(config.audioPath)
  }
  if (config.referencePath && !existsSync(config.referencePath)) {
    config.referencePath = resolveExisting(config.referencePath)
  }
  if (!existsSync(config.audioPath)) {
    config.audioPath = existsSync(fixtures.speech) ? fixtures.speech : fixtures.synthetic
  }
}

function skippedQwenGate(config: SpikeConfig): SpikeMetrics {
  return {
    configId: config.id,
    status: 'fail-gate',
    rtfSustained: 0,
    latencyMs: { p50: 0, p95: 0 },
    wer: emptyWerBreakdown(),
    correctionChurn: 0,
    peakRssBytes: 0,
    cpuPct: 0,
    modelDownloadBytes: 0,
    packagedRuntimeBytes: 0,
    dropped: { chunks: 0, audioMs: 0, bytes: 0 },
    alignAtt: 'not-applicable',
    readiness: emptyReadiness(),
    accelerator: 'cpu',
    finalText: '',
    notes: ['Skipped: Qwen feasibility gate already failed; matrix not expanded']
  }
}

function attachContextPairs(configs: SpikeConfig[], results: SpikeMetrics[]): void {
  const byId = Object.fromEntries(results.map((r) => [r.configId, r]))
  const groups = new Map<string, SpikeConfig[]>()
  for (const config of configs) {
    if (!config.contextPairId) continue
    const list = groups.get(config.contextPairId) ?? []
    list.push(config)
    groups.set(config.contextPairId, list)
  }
  for (const group of groups.values()) {
    const off = group.find((c) => !c.contextPrompt)
    const on = group.find((c) => Boolean(c.contextPrompt))
    if (!off || !on) continue
    const offM = byId[off.id]
    const onM = byId[on.id]
    if (!offM || !onM || !on.referencePath || !on.contextPrompt) continue
    const reference = JSON.parse(readFileSync(on.referencePath, 'utf8')) as TaggedReference
    onM.contextAb = compareContextAb(reference, offM.finalText, onM.finalText, on.contextPrompt)
    onM.notes.push(
      `contextAb recovered=${onM.contextAb.recovered.join(',') || '(none)'} falseInsertions=${onM.contextAb.falseInsertions.join(',') || '(none)'}`
    )
  }
}

function shouldClock(config: SpikeConfig, forceBurst: boolean, forceClocked: boolean): boolean {
  if (forceBurst) return false
  if (forceClocked) return true
  return config.runtime !== 'fake'
}

async function runLocal(config: SpikeConfig, clocked: boolean): Promise<SpikeMetrics> {
  const { metrics } = await runHarness(config, { clocked })
  return metrics
}

function runRestricted(config: SpikeConfig, clocked: boolean, outDir: string): SpikeMetrics {
  const tmpConfig = join(tmpdir(), `vrs-134-${config.id}.json`)
  const outOne = join(outDir, `child-${config.id}.json`)
  writeFileSync(tmpConfig, `${JSON.stringify(config, null, 2)}\n`)
  const extra = clocked ? ['--clocked'] : ['--burst']
  const child = spawnRestricted(
    process.execPath,
    [tsxCli, selfPath, '--config', tmpConfig, '--out-one', outOne, ...extra],
    config.hardware.restriction
  )
  if (child.status !== 0) {
    throw new Error(
      `restricted child failed for ${config.id}: ${child.stderr || child.stdout || String(child.status)}`
    )
  }
  return JSON.parse(readFileSync(outOne, 'utf8')) as SpikeMetrics
}

async function runOne(
  config: SpikeConfig,
  clocked: boolean,
  outDir: string
): Promise<SpikeMetrics> {
  const restriction = config.hardware.approximated ? config.hardware.restriction : undefined
  const already = restriction && process.env.SPIKE_RESTRICTED === restriction
  if (restriction && !already) {
    return runRestricted(config, clocked, outDir)
  }
  return runLocal(config, clocked)
}

async function main(): Promise<void> {
  const fixtures = ensureFixtures()
  const matrixPath = resolveExisting(
    arg('--matrix', join(spikeRoot, 'configs/covering-matrix.json'))!
  )
  const singleRaw = arg('--config')
  const single = singleRaw ? resolveExisting(singleRaw) : undefined
  const outDir = resolveExisting(arg('--out', join(spikeRoot, 'results'))!)
  if (!existsSync(outDir)) mkdirSync(outDir, { recursive: true })
  const outOneRaw = arg('--out-one')
  const outOne = outOneRaw ? resolveExisting(outOneRaw) : undefined
  if (outOne) mkdirSync(join(dirname(outOne)), { recursive: true })
  const forceBurst = process.argv.includes('--burst')
  const forceClocked = process.argv.includes('--clocked')

  const configs: SpikeConfig[] = []
  if (single) {
    const raw = JSON.parse(readFileSync(single, 'utf8')) as { configs?: unknown[] }
    if (Array.isArray(raw.configs)) {
      for (const row of raw.configs) configs.push(parseSpikeConfig(row))
    } else {
      configs.push(parseSpikeConfig(raw))
    }
  } else {
    const matrix = JSON.parse(readFileSync(matrixPath!, 'utf8')) as { configs: unknown[] }
    for (const row of matrix.configs) configs.push(parseSpikeConfig(row))
  }

  for (const config of configs) resolveAudio(config, fixtures)

  if (outOne && configs.length === 1 && !configs[0].twoTier) {
    const clocked = shouldClock(configs[0], forceBurst, forceClocked)
    const metrics = await runLocal(configs[0], clocked)
    writeFileSync(outOne, `${JSON.stringify(metrics, null, 2)}\n`)
    console.log(
      JSON.stringify({ id: metrics.configId, status: metrics.status, rtf: metrics.rtfSustained })
    )
    return
  }

  const results: SpikeMetrics[] = []
  const twoTier = configs.find((c) => c.twoTier)
  let qwenGateFailed = false
  for (const config of configs.filter((c) => !c.twoTier)) {
    if (
      config.family === 'qwen' &&
      config.runtime === 'qwen-pytorch' &&
      !config.qwenGate &&
      config.policy !== 'prefix-rollback' &&
      qwenGateFailed
    ) {
      results.push(skippedQwenGate(config))
      continue
    }
    const clocked = shouldClock(config, forceBurst, forceClocked)
    const metrics = await runOne(config, clocked, outDir)
    results.push(metrics)
    if (config.qwenGate && metrics.status !== 'ok') qwenGateFailed = true
    console.log(
      JSON.stringify(
        { id: metrics.configId, status: metrics.status, rtf: metrics.rtfSustained },
        null,
        0
      )
    )
  }
  if (twoTier?.twoTier) {
    const display = configs.find((c) => c.id === twoTier.twoTier!.display)
    const retrieval = configs.find((c) => c.id === twoTier.twoTier!.retrieval)
    if (display && retrieval) {
      results.push(
        await runTwoTier(display, retrieval, {
          clocked: shouldClock(display, forceBurst, forceClocked)
        })
      )
    }
  }

  attachContextPairs(configs, results)
  const stamp = new Date().toISOString().replace(/[:.]/g, '-')
  const outFile = join(outDir, `metrics-${stamp}.json`)
  writeFileSync(outFile, `${JSON.stringify(results, null, 2)}\n`)
  const table = buildPlatformTable(results)
  const tableFile = join(outDir, `platform-table-${stamp}.json`)
  writeFileSync(tableFile, `${JSON.stringify(table, null, 2)}\n`)
  console.log(`Wrote ${outFile}`)
  console.log(`Wrote ${tableFile}`)
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
