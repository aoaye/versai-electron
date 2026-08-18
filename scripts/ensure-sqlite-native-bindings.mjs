/* eslint-disable @typescript-eslint/explicit-function-return-type */
/**
 * Keep Node (Jest) and Electron copies of better-sqlite3's native addon.
 * `require('better-sqlite3')` does not dlopen; the `.node` loads on `new Database()`.
 * Probe in a child process so a failed dlopen cannot poison this process's module cache.
 */
import { copyFileSync, existsSync, mkdirSync } from 'node:fs'
import { execFileSync, execSync } from 'node:child_process'
import { createRequire } from 'node:module'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { rebuild } from '@electron/rebuild'

const require = createRequire(import.meta.url)
const electronPath = require('electron')
const { version: electronVersion } = require('electron/package.json')
const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const nativeDir = path.join(repoRoot, 'native', 'better-sqlite3')
const releasePath = path.join(
  repoRoot,
  'node_modules',
  'better-sqlite3',
  'build',
  'Release',
  'better_sqlite3.node'
)
const nodeBindingPath = path.join(nativeDir, 'node.node')
const electronBindingPath = path.join(nativeDir, 'electron.node')

function probeSnippet(bindingPath) {
  return (
    "const Database = require('better-sqlite3'); const db = new Database(':memory:', { nativeBinding: " +
    JSON.stringify(bindingPath) +
    ' }); db.close(); process.exit(0)'
  )
}

function probeNode(bindingPath) {
  if (!existsSync(bindingPath)) return false
  try {
    execFileSync(process.execPath, ['-e', probeSnippet(bindingPath)], {
      cwd: repoRoot,
      stdio: ['ignore', 'ignore', 'pipe']
    })
    return true
  } catch {
    return false
  }
}

function probeElectron(bindingPath) {
  if (!existsSync(bindingPath)) return false
  try {
    execFileSync(electronPath, ['-e', probeSnippet(bindingPath)], {
      cwd: repoRoot,
      env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
      stdio: ['ignore', 'ignore', 'pipe']
    })
    return true
  } catch {
    return false
  }
}

function copyReleaseTo(dest) {
  mkdirSync(nativeDir, { recursive: true })
  copyFileSync(releasePath, dest)
}

function ensureNodeBinding() {
  if (probeNode(nodeBindingPath)) return
  if (probeNode(releasePath)) {
    copyReleaseTo(nodeBindingPath)
    return
  }
  console.log('Building better-sqlite3 for system Node (Jest)...')
  execSync('npm rebuild better-sqlite3', { stdio: 'inherit', cwd: repoRoot })
  if (!probeNode(releasePath)) {
    throw new Error('better-sqlite3 could not be loaded under Node after rebuild')
  }
  copyReleaseTo(nodeBindingPath)
}

async function ensureElectronBinding() {
  if (probeElectron(electronBindingPath)) return
  if (probeElectron(releasePath)) {
    copyReleaseTo(electronBindingPath)
    return
  }
  console.log('Building better-sqlite3 for Electron...')
  await rebuild({
    buildPath: repoRoot,
    electronVersion,
    force: true,
    onlyModules: ['better-sqlite3']
  })
  if (!probeElectron(releasePath)) {
    throw new Error('better-sqlite3 could not be loaded under Electron after rebuild')
  }
  copyReleaseTo(electronBindingPath)
}

async function main() {
  ensureNodeBinding()
  await ensureElectronBinding()
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
