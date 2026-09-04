import fs from 'node:fs'
import path from 'node:path'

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

describe('service review Live-mutation invariant (VRS-226 / VRS-278)', () => {
  it('Review modules never import Live/Preview mutators', () => {
    const roots = [
      path.resolve(__dirname, '../../../../src/renderer/src/components/serviceReview'),
      path.resolve(__dirname, '../../../../src/renderer/src/stores/serviceReviewStore.ts'),
      path.resolve(__dirname, '../../../../src/shared/serviceUnderstanding/review'),
      // VRS-278: speaker layer must obey the same invariant — the Speakers
      // panel lives under serviceReview (already covered) but the shared
      // helpers and the identity API surface it depends on must not smuggle
      // Live imports either.
      path.resolve(__dirname, '../../../../src/shared/speakerIdentity/currentAssignments.ts'),
      path.resolve(
        __dirname,
        '../../../../src/renderer/src/components/archive/useArchiveDetailData.ts'
      )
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
