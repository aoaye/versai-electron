/* eslint-disable @typescript-eslint/explicit-function-return-type */
/**
 * Jest's pretest hook rebuilds better-sqlite3 for system Node.
 * Electron needs its own NODE_MODULE_VERSION; probe under Electron and rebuild
 * only when the native binding cannot load.
 *
 * `require('better-sqlite3')` does not dlopen the addon — it loads lazily on
 * `new Database()`. Probe in a child Electron process so a failed dlopen does
 * not cache the broken binding. `electron-builder install-app-deps` skips a
 * stale binary, so this script force-rebuilds with @electron/rebuild.
 */
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { rebuild } from '@electron/rebuild'

const require = createRequire(import.meta.url)
const electronPath = require('electron')
const { version: electronVersion } = require('electron/package.json')
const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

function canLoadBetterSqlite3UnderElectron() {
  try {
    execFileSync(
      electronPath,
      [
        '-e',
        "const Database = require('better-sqlite3'); const db = new Database(':memory:'); db.close(); process.exit(0)"
      ],
      {
        cwd: repoRoot,
        env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
        stdio: ['ignore', 'ignore', 'pipe']
      }
    )
    return true
  } catch {
    return false
  }
}

async function rebuildBetterSqlite3ForElectron() {
  await rebuild({
    buildPath: repoRoot,
    electronVersion,
    force: true,
    onlyModules: ['better-sqlite3']
  })
}

async function main() {
  if (!canLoadBetterSqlite3UnderElectron()) {
    console.log('Rebuilding better-sqlite3 for Electron...')
    await rebuildBetterSqlite3ForElectron()
  }

  if (!canLoadBetterSqlite3UnderElectron()) {
    console.error('better-sqlite3 could not be loaded under Electron after rebuild')
    process.exit(1)
  }
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
