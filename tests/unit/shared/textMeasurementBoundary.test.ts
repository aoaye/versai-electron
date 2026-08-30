import { readdirSync, readFileSync, statSync } from 'fs'
import path from 'path'

const SRC_ROOT = path.join(__dirname, '../../../src')
const REPO_ROOT = path.join(__dirname, '../../..')

function walk(dir: string, files: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    const full = path.join(dir, entry)
    if (statSync(full).isDirectory()) {
      walk(full, files)
      continue
    }
    if (full.endsWith('.ts') || full.endsWith('.tsx')) files.push(full)
  }
  return files
}

describe('VRS-120 dependency and call-site audits', () => {
  it('shared and main never import the renderer DOM text measurer', () => {
    const forbidden = ['domTextMeasurer', 'createDomTextMeasurer', 'waitForDocumentFonts']
    const roots = [path.join(SRC_ROOT, 'shared'), path.join(SRC_ROOT, 'main')]
    const hits: string[] = []
    for (const root of roots) {
      for (const file of walk(root)) {
        const text = readFileSync(file, 'utf8')
        if (forbidden.some((token) => text.includes(token))) {
          hits.push(path.relative(REPO_ROOT, file).replaceAll('\\', '/'))
        }
      }
    }
    expect(hits).toEqual([])
  })

  it('compositor SlideStageContent does not call measureTextBlock or fitOrDetectOverflow', () => {
    const file = path.join(SRC_ROOT, 'renderer/src/components/workspace/SlideStageContent.tsx')
    const text = readFileSync(file, 'utf8')
    expect(text).not.toMatch(/measureTextBlock/)
    expect(text).not.toMatch(/fitOrDetectOverflow/)
    expect(text).not.toMatch(/createDomTextMeasurer/)
    expect(text).not.toMatch(/createFakeTextMeasurer/)
    // Consume-only: applies resolvedFontScale metadata
    expect(text).toMatch(/resolvedFontScale/)
  })

  it('authored overflow path still uses authoredOverflow only in editor/canvas/compositor', () => {
    const authoredCallers = [
      'renderer/src/components/workspace/SlideDeckEditor.tsx',
      'renderer/src/components/designCanvas/DesignCanvas.tsx',
      'renderer/src/components/workspace/SlideStageContent.tsx'
    ]
    for (const rel of authoredCallers) {
      const text = readFileSync(path.join(SRC_ROOT, rel), 'utf8')
      expect(text).toMatch(/measureAuthoredOverflowFromGeometry/)
      expect(text).not.toMatch(/fitOrDetectOverflow/)
      expect(text).not.toMatch(/createDomTextMeasurer/)
      expect(text).not.toMatch(/measureTextBlock\s*\(/)
    }
  })
})
