import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { performance } from 'node:perf_hooks'
import { localRecordingLyrics } from '../../src/media/recordingLyrics'
import { lyricWord } from '../../src/shared/songModel/lyricReview'

interface Example {
  file: string
  region: 'full' | 'center' | 'lower'
  pages: string[][]
}
function tokens(pages: string[][]): string[] {
  return pages.flat().join(' ').split(/\s+/).map(lyricWord).filter(Boolean)
}
function wordEdits(reference: string[], actual: string[]): number {
  let prev = Array.from({ length: actual.length + 1 }, (_, i) => i)
  for (const [i, word] of reference.entries()) {
    const curr = [i + 1]
    actual.forEach((value, j) =>
      curr.push(Math.min(curr[j] + 1, prev[j + 1] + 1, prev[j] + Number(word !== value)))
    )
    prev = curr
  }
  return prev[actual.length]
}
async function run(): Promise<void> {
  const manifest = process.argv[2]
  if (!manifest)
    throw new Error(
      'Supply a JSON manifest with a file, region and reference pages for each example.'
    )
  const examples: Example[] = JSON.parse(await readFile(manifest, 'utf8'))
  for (const example of examples) {
    const ref = tokens(example.pages)
    if (!ref.length) throw new Error('Reference pages must contain words.')
    const file = path.resolve(path.dirname(manifest), example.file)
    for (const region of new Set(['full' as const, example.region])) {
      const start = performance.now()
      const result = await localRecordingLyrics(file, 'ocr', undefined, true, region)
      const pages = result.cues.map((c) => c.lines)
      const exact = example.pages.filter(
        (page, i) => pages[i] && tokens([page]).join(' ') === tokens([pages[i]]).join(' ')
      ).length
      const errors = wordEdits(ref, tokens(pages))
      console.log(
        JSON.stringify({
          file: example.file,
          region,
          actualPages: pages.length,
          referencePages: example.pages.length,
          exactPagesAtIndex: exact,
          wordEdits: errors,
          referenceWords: ref.length,
          wer: errors / ref.length,
          elapsedMs: Math.round(performance.now() - start)
        })
      )
    }
  }
}
void run().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
