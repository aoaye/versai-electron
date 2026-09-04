import fs from 'node:fs'
import path from 'node:path'

/**
 * VRS-271: Archive workspace, store, and hook code must never import or invoke
 * Live/Preview mutators. Opening or refining Archive is an inspection activity
 * and cannot mutate presentation, output, slide, service-flow, media, or live
 * paths. Mirrors the invariant from VRS-226 Service Review.
 */
const FORBIDDEN = [
  /['"].*presentationStore/,
  /['"].*slideStore/,
  /['"].*outputStore/,
  /['"].*mediaStore/,
  /['"].*goLive/,
  /['"].*serviceFlow/,
  /['"].*\/live\//,
  /['"].*stageRuntime/,
  /window\.api\.audience/,
  /window\.api\.stage/,
  /window\.api\.stream/,
  /presentPreview|goLive\(/,
  /createTask|sendEmail|sendMessage/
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

describe('Archive workspace Live-mutation invariant (VRS-271)', () => {
  it('Archive modules never import Live/Preview mutators', () => {
    const roots = [
      path.resolve(__dirname, '../../../src/renderer/src/components/archive'),
      path.resolve(__dirname, '../../../src/renderer/src/stores/archiveStore.ts')
    ]
    const offenders: string[] = []
    const files = roots.flatMap((root) =>
      fs.existsSync(root) && fs.statSync(root).isDirectory() ? collectFiles(root) : [root]
    )
    for (const file of files) {
      if (!fs.existsSync(file)) continue
      const contents = fs.readFileSync(file, 'utf-8')
      for (const pattern of FORBIDDEN) {
        if (pattern.test(contents)) {
          offenders.push(`${file}: matched ${pattern}`)
        }
      }
    }
    expect(offenders).toEqual([])
  })
})
