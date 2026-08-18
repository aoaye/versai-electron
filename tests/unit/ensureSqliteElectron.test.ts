import { readFileSync } from 'node:fs'
import path from 'node:path'

const repoRoot = path.join(__dirname, '../..')

describe('better-sqlite3 Electron ABI hook', () => {
  it('runs before npm run dev and npm start', () => {
    const pkg = JSON.parse(readFileSync(path.join(repoRoot, 'package.json'), 'utf-8')) as {
      scripts: Record<string, string>
    }
    const hook = 'node scripts/ensure-better-sqlite3-for-electron.mjs'
    expect(pkg.scripts.predev).toBe(hook)
    expect(pkg.scripts.prestart).toBe(hook)
  })

  it('probes better-sqlite3 under Electron before rebuilding', () => {
    const script = readFileSync(
      path.join(repoRoot, 'scripts/ensure-better-sqlite3-for-electron.mjs'),
      'utf-8'
    )
    expect(script).toContain('ELECTRON_RUN_AS_NODE')
    expect(script).toContain("new Database(':memory:')")
    expect(script).toContain('@electron/rebuild')
    expect(script).toContain('force: true')
  })

  it('opens an in-memory database in the Jest probe so ABI mismatches are not skipped', () => {
    const script = readFileSync(
      path.join(repoRoot, 'scripts/ensure-better-sqlite3-for-node.mjs'),
      'utf-8'
    )
    expect(script).toContain("new Database(':memory:')")
  })
})
