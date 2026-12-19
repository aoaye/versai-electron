import { readFileSync } from 'node:fs'
import path from 'node:path'

const repoRoot = path.join(__dirname, '../..')

describe('better-sqlite3 native binding probes', () => {
  it('runs the same ensure script before dev, start, and every test script', () => {
    const pkg = JSON.parse(readFileSync(path.join(repoRoot, 'package.json'), 'utf-8')) as {
      scripts: Record<string, string>
    }
    const hook = 'node scripts/ensure-sqlite-native-bindings.mjs'
    expect(pkg.scripts.predev).toBe(hook)
    expect(pkg.scripts.prestart).toBe(hook)
    expect(pkg.scripts.pretest).toBe(hook)
    expect(pkg.scripts['pretest:unit']).toBe(hook)
    expect(pkg.scripts['pretest:e2e']).toBe(hook)
  })
})
