/* eslint-disable @typescript-eslint/explicit-function-return-type */
/**
 * electron-builder install-app-deps rebuilds native modules for Electron's Node ABI.
 * Jest runs on system Node, so better-sqlite3 must be rebuilt when the load fails.
 *
 * Probe in a child process: the native addon is loaded lazily on `new Database()`,
 * and a failed dlopen in this process would cache the broken binding across rebuild.
 */
import { execFileSync, execSync } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

function canLoadBetterSqlite3() {
  try {
    execFileSync(
      process.execPath,
      [
        '-e',
        "const Database = require('better-sqlite3'); const db = new Database(':memory:'); db.close(); process.exit(0)"
      ],
      { cwd: repoRoot, stdio: ['ignore', 'ignore', 'pipe'] }
    )
    return true
  } catch {
    return false
  }
}

if (!canLoadBetterSqlite3()) {
  console.log('Rebuilding better-sqlite3 for system Node (Jest)...')
  execSync('npm rebuild better-sqlite3', { stdio: 'inherit', cwd: repoRoot })
}

if (!canLoadBetterSqlite3()) {
  console.error('better-sqlite3 could not be loaded after rebuild')
  process.exit(1)
}
