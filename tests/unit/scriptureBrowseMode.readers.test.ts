import { readdirSync, readFileSync, statSync } from 'fs'
import path from 'path'

const SRC_ROOT = path.join(__dirname, '../../src')
const ALLOWED = new Set([
  'shared/types.ts',
  'shared/index.ts',
  'main/store.ts',
  'renderer/src/stores/settingsStore.ts',
  'renderer/src/hooks/useScriptureBrowse.ts',
  'renderer/src/components/settings/sections/MediaSection.tsx',
  'renderer/src/components/workspace/ScriptureLibraryBrowser.tsx'
])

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

describe('scriptureBrowseMode readers', () => {
  it('is only named in settings persistence, the settings control, useScriptureBrowse, and the library chapter preserve path', () => {
    const hits = walk(SRC_ROOT)
      .map((file) => ({
        rel: path.relative(SRC_ROOT, file).replaceAll('\\', '/'),
        text: readFileSync(file, 'utf8')
      }))
      .filter((file) => file.text.includes('scriptureBrowseMode'))
      .map((file) => file.rel)

    expect(hits.sort()).toEqual([...ALLOWED].sort())
  })
})
