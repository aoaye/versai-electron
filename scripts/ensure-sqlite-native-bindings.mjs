import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
// better-sqlite3 13 ships a Node-API addon shared by both runtimes.
// Probe the actual FTS operation used for search without touching the user's library.
const probe = `
  const Database = require('better-sqlite3')
  const db = new Database(':memory:')
  db.exec('CREATE VIRTUAL TABLE verses USING fts5(text)')
  db.close()
`
execFileSync(process.execPath, ['-e', probe], { stdio: 'inherit' })
execFileSync(require('electron'), ['-e', probe], {
  env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
  stdio: 'inherit'
})
