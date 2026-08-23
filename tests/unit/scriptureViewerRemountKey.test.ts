import { readFileSync } from 'fs'
import path from 'path'

describe('ScriptureViewer remount key', () => {
  it('does not remount when only the browse chapter indicator changes', () => {
    const source = readFileSync(path.join(__dirname, '../../src/renderer/src/App.tsx'), 'utf8')
    expect(source).toMatch(
      /<ScriptureViewer\s+key=\{`\$\{primaryTranslationId \?\? ''\}-\$\{activeBook\?\.bookNumber \?\? ''\}`\}/
    )
    expect(source).not.toMatch(/key=\{`\$\{activeBook\?\.bookNumber \?\? ''\}-\$\{activeChapter/)
  })
})
