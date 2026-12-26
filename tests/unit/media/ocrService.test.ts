import { promises as fs } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { probeBundledOcr, resolveBundledOcrLocation } from '../../../src/media/ocrService'
import { readLyricFrame } from '../../../src/media/recordingLyrics'

describe('VRS-473 bundled WASM OCR service', () => {
  it('resolves packaged app.asar.unpacked traineddata and returns missing when absent', async () => {
    const tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'versai-ocr-test-'))
    try {
      const emptyCwd = path.join(tempRoot, 'empty-cwd')
      const resourcesPath = path.join(tempRoot, 'resources')
      await fs.mkdir(emptyCwd, { recursive: true })
      await fs.mkdir(resourcesPath, { recursive: true })

      expect(resolveBundledOcrLocation({ resourcesPath, cwd: emptyCwd })).toBeNull()
      expect(probeBundledOcr({ resourcesPath, cwd: emptyCwd })).toBe('missing')

      const unpackedDir = path.join(
        resourcesPath,
        'app.asar.unpacked',
        'node_modules',
        '@tesseract.js-data',
        'eng',
        '4.0.0_best_int'
      )
      await fs.mkdir(unpackedDir, { recursive: true })
      await fs.writeFile(path.join(unpackedDir, 'eng.traineddata.gz'), Buffer.from([0x1f, 0x8b]))

      expect(resolveBundledOcrLocation({ resourcesPath, cwd: emptyCwd })).toEqual({
        langPath: unpackedDir,
        gzip: true
      })
      expect(probeBundledOcr({ resourcesPath, cwd: emptyCwd })).toBe('ready')
    } finally {
      await fs.rm(tempRoot, { recursive: true, force: true })
    }
  })

  it('parses TSV word confidence via readLyricFrame', () => {
    const tsv = [
      'level\tpage_num\tblock_num\tpar_num\tline_num\tword_num\tleft\ttop\twidth\theight\tconf\ttext',
      '5\t1\t1\t1\t1\t1\t0\t0\t50\t20\t95\tAmazing',
      '5\t1\t1\t1\t1\t2\t60\t0\t50\t20\t92\tgrace',
      '5\t1\t1\t1\t2\t1\t0\t30\t40\t20\t94\tHow',
      '5\t1\t1\t1\t2\t2\t50\t30\t50\t20\t96\tsweet'
    ].join('\n')

    expect(readLyricFrame(tsv)).toEqual(['Amazing grace', 'How sweet'])
  })
})
