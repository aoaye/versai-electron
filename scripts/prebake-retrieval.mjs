/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { createHash } from 'node:crypto'
import { cp, mkdir, readFile, stat, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'

const ROOT = resolve(import.meta.dirname, '..')
const CANONICAL_VERSES_PATH = join(ROOT, 'src', 'db', 'data', 'canonical-verses.json')
const OUT_DIR = join(ROOT, 'resources', 'models', 'retrieval')
const WEB_CACHE_DIR = join(ROOT, '.cache', 'web-json')

const args = Object.fromEntries(
  process.argv
    .slice(2)
    .flatMap((arg, i, arr) =>
      arg.startsWith('--') && arr[i + 1] && !arr[i + 1].startsWith('--')
        ? [[arg.slice(2), arr[i + 1]]]
        : []
    )
)

const MODEL_ID = args.model || 'Snowflake/snowflake-arctic-embed-s'
const ARTIFACT_NAME = args.artifact || 'balanced-arctic-embed-s-web-384-int8.bin'
const DIMENSION = Number(args.dim || 384)
const DTYPE = args.dtype || 'q8'
const DOC_PREFIX = args['doc-prefix'] || ''
const BUNDLE_MODEL = args.bundle !== 'false'
const HEADER_BYTES = 64
const FORMAT_VERSION = 1
const DTYPE_INT8 = 1
const INT8_SCALE = 127
const BATCH_SIZE = 64

const BOOK_FILE_MAP = {
  GEN: 'genesis',
  EXO: 'exodus',
  LEV: 'leviticus',
  NUM: 'numbers',
  DEU: 'deuteronomy',
  JOS: 'joshua',
  JDG: 'judges',
  RUT: 'ruth',
  '1SA': '1samuel',
  '2SA': '2samuel',
  '1KI': '1kings',
  '2KI': '2kings',
  '1CH': '1chronicles',
  '2CH': '2chronicles',
  EZR: 'ezra',
  NEH: 'nehemiah',
  EST: 'esther',
  JOB: 'job',
  PSA: 'psalms',
  PRO: 'proverbs',
  ECC: 'ecclesiastes',
  SNG: 'songofsolomon',
  ISA: 'isaiah',
  JER: 'jeremiah',
  LAM: 'lamentations',
  EZK: 'ezekiel',
  DAN: 'daniel',
  HOS: 'hosea',
  JOL: 'joel',
  AMO: 'amos',
  OBD: 'obadiah',
  JON: 'jonah',
  MIC: 'micah',
  NAH: 'nahum',
  HAB: 'habakkuk',
  ZEP: 'zephaniah',
  HAG: 'haggai',
  ZEC: 'zechariah',
  MAL: 'malachi',
  MAT: 'matthew',
  MRK: 'mark',
  LUK: 'luke',
  JHN: 'john',
  ACT: 'acts',
  ROM: 'romans',
  '1CO': '1corinthians',
  '2CO': '2corinthians',
  GAL: 'galatians',
  EPH: 'ephesians',
  PHP: 'philippians',
  COL: 'colossians',
  '1TH': '1thessalonians',
  '2TH': '2thessalonians',
  '1TI': '1timothy',
  '2TI': '2timothy',
  TIT: 'titus',
  PHM: 'philemon',
  HEB: 'hebrews',
  JAS: 'james',
  '1PE': '1peter',
  '2PE': '2peter',
  '1JN': '1john',
  '2JN': '2john',
  '3JN': '3john',
  JUD: 'jude',
  REV: 'revelation'
}

async function fetchBookJson(bookId) {
  const slug = BOOK_FILE_MAP[bookId]
  if (!slug) {
    throw new Error(`Unknown bookId: ${bookId}`)
  }
  await mkdir(WEB_CACHE_DIR, { recursive: true })
  const cachePath = join(WEB_CACHE_DIR, `${slug}.json`)
  try {
    const raw = await readFile(cachePath, 'utf8')
    return JSON.parse(raw)
  } catch {
    const url = `https://raw.githubusercontent.com/TehShrike/world-english-bible/master/json/${slug}.json`
    const res = await fetch(url)
    if (!res.ok) {
      throw new Error(`Failed to fetch ${url}: ${res.status} ${res.statusText}`)
    }
    const text = await res.text()
    await writeFile(cachePath, text, 'utf8')
    return JSON.parse(text)
  }
}

function l2Normalize(vec) {
  let sumSq = 0
  for (let i = 0; i < vec.length; i += 1) {
    sumSq += vec[i] * vec[i]
  }
  const norm = Math.sqrt(sumSq)
  const out = new Float32Array(vec.length)
  if (norm === 0) return out
  for (let i = 0; i < vec.length; i += 1) {
    out[i] = vec[i] / norm
  }
  return out
}

async function loadWebVerses(canonicalVerses) {
  const textById = new Map()
  const bookIds = [...new Set(canonicalVerses.map((v) => v.bookId))]
  console.log(`Loading ${bookIds.length} WEB books...`)

  for (const bookId of bookIds) {
    const entries = await fetchBookJson(bookId)
    for (const entry of entries) {
      if (entry.type !== 'paragraph text' && entry.type !== 'line text') continue
      const key = `${bookId}.${entry.chapterNumber}.${entry.verseNumber}`
      const prev = textById.get(key)
      const chunk = String(entry.value ?? '').trim()
      if (!chunk) continue
      textById.set(key, prev ? `${prev} ${chunk}` : chunk)
    }
  }

  let matched = 0
  const texts = canonicalVerses.map((cv) => {
    const text = textById.get(cv.id)
    if (text) {
      matched += 1
      return text
    }
    return ''
  })
  console.log(`Matched ${matched}/${canonicalVerses.length} canonical verses in WEB.`)
  return texts
}

async function main() {
  const canonicalRaw = await readFile(CANONICAL_VERSES_PATH, 'utf8')
  const canonicalVerses = JSON.parse(canonicalRaw).sort((a, b) => a.ordinal - b.ordinal)
  const texts = await loadWebVerses(canonicalVerses)

  const { env, pipeline } = await import('@huggingface/transformers')
  const transformersCache = join(ROOT, '.cache', 'transformers')
  await mkdir(transformersCache, { recursive: true })
  env.cacheDir = transformersCache

  console.log(`Loading ${MODEL_ID} (${DTYPE})...`)
  const extractor = await pipeline('feature-extraction', MODEL_ID, { dtype: DTYPE })

  const rowCount = canonicalVerses.length
  const totalBytes = HEADER_BYTES + rowCount * DIMENSION
  const output = Buffer.alloc(totalBytes)

  // Write 64-byte VRSI header (matches src/main/retrieval/vectorArtifactFormat.ts)
  Buffer.from('VRSI').copy(output, 0)
  output.writeUInt32LE(FORMAT_VERSION, 4)
  output.writeUInt8(DTYPE_INT8, 8)
  output.writeUInt8(0, 9)
  output.writeUInt16LE(DIMENSION, 10)
  output.writeUInt32LE(rowCount, 12)
  output.writeFloatLE(INT8_SCALE, 16)

  const matrixView = new Int8Array(
    output.buffer,
    output.byteOffset + HEADER_BYTES,
    rowCount * DIMENSION
  )
  const t0 = Date.now()

  for (let start = 0; start < rowCount; start += BATCH_SIZE) {
    const batch = texts.slice(start, start + BATCH_SIZE).map((t) => (t ? `${DOC_PREFIX}${t}` : ' '))
    const res = await extractor(batch, { pooling: 'mean', normalize: true })
    const stride = Math.round(res.data.length / batch.length)
    const data = res.data
    for (let r = 0; r < batch.length; r += 1) {
      const slice = l2Normalize(data.subarray(r * stride, r * stride + DIMENSION))
      const rowOffset = (start + r) * DIMENSION
      for (let c = 0; c < DIMENSION; c += 1) {
        const scaled = Math.round(slice[c] * INT8_SCALE)
        matrixView[rowOffset + c] = Math.max(-INT8_SCALE, Math.min(INT8_SCALE, scaled))
      }
    }
    if ((start / BATCH_SIZE) % 25 === 0 || start + BATCH_SIZE >= rowCount) {
      const done = Math.min(start + BATCH_SIZE, rowCount)
      const elapsedSec = ((Date.now() - t0) / 1000).toFixed(1)
      console.log(`Embedded ${done}/${rowCount} (${elapsedSec}s)`)
    }
  }

  await extractor.dispose?.()

  await mkdir(OUT_DIR, { recursive: true })
  const binPath = join(OUT_DIR, ARTIFACT_NAME)
  await writeFile(binPath, output)
  const sha256 = createHash('sha256').update(output).digest('hex')

  // Copy downloaded HuggingFace model snapshot into resources/models/retrieval/<MODEL_ID>
  if (BUNDLE_MODEL) {
    const cachedModelDir = join(transformersCache, ...MODEL_ID.split('/'))
    const bundledModelDir = join(OUT_DIR, ...MODEL_ID.split('/'))
    const cachedStat = await stat(cachedModelDir).catch(() => null)
    if (cachedStat?.isDirectory()) {
      await cp(cachedModelDir, bundledModelDir, { recursive: true, force: true })
      console.log(`Bundled model files into ${bundledModelDir}`)
    }
  }

  console.log('\n=== Pre-bake complete ===')
  console.log(`Artifact: ${binPath}`)
  console.log(`rawByteCount: ${output.byteLength}`)
  console.log(`rawSha256: ${sha256}`)
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
