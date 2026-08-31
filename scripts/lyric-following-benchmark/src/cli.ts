#!/usr/bin/env node
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  runLyricFollowingHarness,
  stableStringify
} from '../../../src/shared/lyricTracking/replay/harness.ts'
import {
  FixtureValidationError,
  parseFixtureBundle
} from '../../../src/shared/lyricTracking/replay/validateFixture.ts'

const here = dirname(fileURLToPath(import.meta.url))
const defaultFixturePath = join(here, '../fixtures/synthetic-corpus.json')
const defaultOutDir = join(here, '../results')

function usage(): never {
  console.error(
    `Usage: benchmark:lyric-following [--fixture <path>] [--out <dir>] [--validate-only]`
  )
  process.exit(1)
}

function parseArgs(argv: string[]): {
  fixturePath: string
  outDir: string
  validateOnly: boolean
} {
  let fixturePath = defaultFixturePath
  let outDir = defaultOutDir
  let validateOnly = false

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    if (arg === '--fixture') {
      fixturePath = argv[++i] ?? usage()
    } else if (arg === '--out') {
      outDir = argv[++i] ?? usage()
    } else if (arg === '--validate-only') {
      validateOnly = true
    } else if (arg === '--help' || arg === '-h') {
      usage()
    } else {
      console.error(`Unknown argument: ${arg}`)
      usage()
    }
  }

  return { fixturePath, outDir, validateOnly }
}

async function main(): Promise<void> {
  const { fixturePath, outDir, validateOnly } = parseArgs(process.argv.slice(2))

  let raw: unknown
  try {
    raw = JSON.parse(readFileSync(fixturePath, 'utf8'))
  } catch (error) {
    console.error(`Failed to read fixture ${fixturePath}:`, error)
    process.exit(1)
  }

  let bundle
  try {
    bundle = parseFixtureBundle(raw)
  } catch (error) {
    if (error instanceof FixtureValidationError) {
      console.error(error.message)
      process.exit(1)
    }
    throw error
  }

  if (validateOnly) {
    console.log(`Fixture valid: ${fixturePath} (${bundle.cases.length} cases)`)
    return
  }

  const result = runLyricFollowingHarness({ fixture: bundle, fixturePath })
  mkdirSync(outDir, { recursive: true })
  const jsonPath = join(outDir, 'report.json')
  const mdPath = join(outDir, 'report.md')
  writeFileSync(jsonPath, `${result.json}\n`, 'utf8')
  writeFileSync(mdPath, result.markdown, 'utf8')
  console.log(`Wrote ${jsonPath}`)
  console.log(`Wrote ${mdPath}`)
  console.log(stableStringify({ aggregate: result.report.aggregate }))
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
