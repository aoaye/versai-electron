import fs from 'node:fs'
import path from 'node:path'

/**
 * Guard: time-code modules must not import any live presentation, media, or
 * slide-advance surface. This test walks the source directories and flags any
 * forbidden import. If new legitimate imports appear, extend the allow-list;
 * do not weaken the check.
 */

const FORBIDDEN = [
  /['"].*presentationStore/,
  /['"].*slideStore/,
  /['"].*outputStore/,
  /['"].*mediaStore/,
  /['"].*goLive/,
  /['"].*serviceFlow/,
  /['"].*live\//,
  /window\.api\.audience/,
  /window\.api\.stage/,
  /window\.api\.stream/
]

const rootDirs = [
  path.resolve(__dirname, '../../../src/shared/timeCode'),
  path.resolve(__dirname, '../../../src/renderer/src/timeCode')
]

function collectFiles(dir: string): string[] {
  if (!fs.existsSync(dir)) return []
  const entries = fs.readdirSync(dir, { withFileTypes: true })
  const files: string[] = []
  for (const entry of entries) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      files.push(...collectFiles(full))
    } else if (/\.(ts|tsx|js)$/.test(entry.name)) {
      files.push(full)
    }
  }
  return files
}

describe('time-code isolation from presentation stores', () => {
  it('does not import slide/media/go-live modules', () => {
    const offenders: string[] = []
    for (const dir of rootDirs) {
      for (const file of collectFiles(dir)) {
        const contents = fs.readFileSync(file, 'utf-8')
        for (const pattern of FORBIDDEN) {
          if (pattern.test(contents)) {
            offenders.push(`${file}: matched ${pattern}`)
          }
        }
      }
    }
    expect(offenders).toEqual([])
  })
})
