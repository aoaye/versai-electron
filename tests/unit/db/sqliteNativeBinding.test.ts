import { mkdirSync, writeFileSync, rmSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {
  currentSqliteRuntime,
  sqliteBindingFileName,
  sqliteDatabaseOptions,
  sqliteNativeBindingPath,
  sqliteNativeDir
} from '../../../src/db/sqliteNativeBinding'

describe('sqliteNativeBinding', () => {
  it('names Node and Electron copies separately', () => {
    expect(sqliteBindingFileName('node')).toBe('node.node')
    expect(sqliteBindingFileName('electron')).toBe('electron.node')
  })

  it('treats Jest as the Node runtime', () => {
    expect(currentSqliteRuntime()).toBe('node')
  })

  it('does not pin a packaged Electron app to the dual-copy directory', () => {
    expect(sqliteNativeBindingPath({ packaged: true })).toBeUndefined()
    expect(sqliteDatabaseOptions({ packaged: true })).toEqual({})
  })

  it('points unpackaged runtimes at native/better-sqlite3', () => {
    const nativeDir = sqliteNativeDir('/tmp/versai-root')
    expect(nativeDir).toBe(path.join('/tmp/versai-root', 'native', 'better-sqlite3'))
    expect(sqliteNativeBindingPath({ nativeDir, runtime: 'electron' })).toBe(
      path.join(nativeDir, 'electron.node')
    )
  })

  it('throws when the runtime copy is missing', () => {
    const nativeDir = path.join(os.tmpdir(), `versai-sqlite-binding-${Date.now()}`)
    mkdirSync(nativeDir, { recursive: true })
    try {
      expect(() => sqliteDatabaseOptions({ nativeDir, runtime: 'node' })).toThrow(
        /SQLite native binding missing/
      )
    } finally {
      rmSync(nativeDir, { recursive: true, force: true })
    }
  })

  it('passes nativeBinding when the runtime copy exists', () => {
    const nativeDir = path.join(os.tmpdir(), `versai-sqlite-binding-${Date.now()}`)
    mkdirSync(nativeDir, { recursive: true })
    const binding = path.join(nativeDir, 'node.node')
    writeFileSync(binding, '')
    try {
      expect(sqliteDatabaseOptions({ nativeDir, runtime: 'node' })).toEqual({
        nativeBinding: binding
      })
    } finally {
      rmSync(nativeDir, { recursive: true, force: true })
    }
  })
})
