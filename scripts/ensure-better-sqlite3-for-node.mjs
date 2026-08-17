/* eslint-disable @typescript-eslint/explicit-function-return-type */
/**
 * electron-builder install-app-deps rebuilds native modules for Electron's Node ABI.
 * Jest runs on system Node, so better-sqlite3 must be rebuilt when the load fails.
 */
import { execSync } from 'node:child_process'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)

function canLoadBetterSqlite3() {
  try {
    require('better-sqlite3')
    return true
  } catch {
    return false
  }
}

if (!canLoadBetterSqlite3()) {
  console.log('Rebuilding better-sqlite3 for system Node (Jest)...')
  execSync('npm rebuild better-sqlite3', { stdio: 'inherit' })
}

if (!canLoadBetterSqlite3()) {
  console.error('better-sqlite3 could not be loaded after rebuild')
  process.exit(1)
}
