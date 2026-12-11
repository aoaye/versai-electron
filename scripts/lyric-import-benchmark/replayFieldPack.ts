import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { localRecordingLyrics } from '../../src/media/recordingLyrics'
import manifest from './worship-field-manifest.json'

async function replay(): Promise<void> {
  const root = process.argv[2]
  if (!root) throw new Error('Supply the local worship field pack directory.')
  async function checkFile(row: { file: string; sha256: string }): Promise<string> {
    const file = path.resolve(root, row.file)
    if (
      createHash('sha256')
        .update(await readFile(file))
        .digest('hex') !== row.sha256
    )
      throw new Error('Checksum mismatch for ' + row.file)
    return file
  }
  async function measure(
    file: string,
    method: 'ocr' | 'captions',
    brightText: boolean,
    region: 'full' | 'center' | 'lower',
    track = 1
  ): Promise<void> {
    const start = performance.now()
    const sample = { file: path.relative(root, file), method, region, brightText, track }
    try {
      const result = await localRecordingLyrics(file, method, undefined, brightText, region, track)
      console.log(
        JSON.stringify({
          ...sample,
          cues: result.cues.length,
          elapsedMs: Math.round(performance.now() - start)
        })
      )
    } catch (error) {
      console.log(
        JSON.stringify({ ...sample, error: error instanceof Error ? error.message : String(error) })
      )
    }
  }
  for (const row of manifest.videos) {
    const file = await checkFile(row)
    const region = row.ocrRegion
    if (region !== 'center' && region !== 'lower' && region !== 'full')
      throw new Error('Invalid screen area')
    await measure(file, 'ocr', true, region)
    if (row.key === 'hillsong') await measure(file, 'ocr', false, region)
  }
  for (const row of manifest.fixtures) {
    const file = await checkFile(row)
    if (row.file.startsWith('captions/')) await measure(file, 'captions', false, 'full')
    if (row.file.endsWith('brief-bridge.mp4')) await measure(file, 'ocr', true, 'full')
    if (row.file.endsWith('two-caption-tracks.mkv'))
      for (const track of [1, 2, 3]) await measure(file, 'captions', false, 'full', track)
  }
}
void replay().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
