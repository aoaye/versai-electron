import fs from 'node:fs'
import path from 'node:path'
import type Database from 'better-sqlite3'

export const SQLITE_NODE_BINDING_FILE = 'node.node'
export const SQLITE_ELECTRON_BINDING_FILE = 'electron.node'

export type SqliteNativeRuntime = 'node' | 'electron'

export function currentSqliteRuntime(): SqliteNativeRuntime {
  return typeof process.versions.electron === 'string' ? 'electron' : 'node'
}

export function sqliteBindingFileName(
  runtime: SqliteNativeRuntime = currentSqliteRuntime()
): string {
  return runtime === 'electron' ? SQLITE_ELECTRON_BINDING_FILE : SQLITE_NODE_BINDING_FILE
}

export function findSqliteRepoRoot(startDirs: string[] = [process.cwd(), __dirname]): string {
  for (const start of startDirs) {
    let dir = path.resolve(start)
    for (let i = 0; i < 8; i++) {
      if (
        fs.existsSync(path.join(dir, 'package.json')) &&
        fs.existsSync(path.join(dir, 'src', 'db'))
      ) {
        return dir
      }
      const parent = path.dirname(dir)
      if (parent === dir) break
      dir = parent
    }
  }
  return process.cwd()
}

export function sqliteNativeDir(repoRoot: string = findSqliteRepoRoot()): string {
  return path.join(repoRoot, 'native', 'better-sqlite3')
}

export function sqliteNativeBindingPath(options?: {
  packaged?: boolean
  runtime?: SqliteNativeRuntime
  nativeDir?: string
}): string | undefined {
  if (options?.packaged) return undefined
  return path.join(options?.nativeDir ?? sqliteNativeDir(), sqliteBindingFileName(options?.runtime))
}

export function sqliteDatabaseOptions(options?: {
  packaged?: boolean
  runtime?: SqliteNativeRuntime
  nativeDir?: string
}): Database.Options {
  const nativeBinding = sqliteNativeBindingPath(options)
  if (!nativeBinding) return {}
  if (!fs.existsSync(nativeBinding)) {
    throw new Error(
      `SQLite native binding missing at ${nativeBinding}. ` +
        'Run npm test or npm run dev so scripts/ensure-sqlite-native-bindings.mjs can build it.'
    )
  }
  return { nativeBinding }
}
