import fs from 'node:fs'
import path from 'node:path'
import { liveProvisionalEnabled } from '../../../../src/main/serviceUnderstanding/serviceNotesHost'

const FORBIDDEN = [
  /['"].*presentationStore/,
  /['"].*slideStore/,
  /['"].*outputStore/,
  /['"].*mediaStore/,
  /['"].*goLive/,
  /['"].*serviceFlow/,
  /['"].*\/live\//,
  /['"].*stageRuntime/,
  /ipcMain\.handle\(['"]stage:/,
  /ipcMain\.handle\(['"]audience:/,
  /ipcMain\.handle\(['"]stream:/,
  /ipcMain\.handle\(['"]serviceEvents:(startRun|append|appendBatch)/,
  /window\.api\.audience/,
  /window\.api\.stage/,
  /window\.api\.stream/,
  /createTask|sendEmail|sendMessage/
]

const rootFiles = [
  path.resolve(__dirname, '../../../../src/main/ipc/handlers/serviceNotes.ts'),
  path.resolve(__dirname, '../../../../src/main/serviceUnderstanding/serviceNotesHost.ts'),
  path.resolve(__dirname, '../../../../src/db/repositories/serviceNotesRepository.ts')
]

function collectFiles(dir: string): string[] {
  if (!fs.existsSync(dir)) return []
  const entries = fs.readdirSync(dir, { withFileTypes: true })
  const files: string[] = []
  for (const entry of entries) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      files.push(...collectFiles(full))
    } else if (/\.(ts|tsx|js)$/.test(entry.name)) {
      files.push(full)
    }
  }
  return files
}

describe('service notes Live-mutation invariant (VRS-225)', () => {
  it('hard-disables live provisional processing', () => {
    expect(liveProvisionalEnabled).toBe(false)
  })

  it('notes IPC/handler modules do not import presentation or Live control paths', () => {
    const offenders: string[] = []
    const files = [
      ...rootFiles,
      ...collectFiles(path.resolve(__dirname, '../../../../src/shared/serviceUnderstanding/notes'))
    ]
    for (const file of files) {
      if (!fs.existsSync(file)) continue
      const contents = fs.readFileSync(file, 'utf-8')
      for (const pattern of FORBIDDEN) {
        if (pattern.test(contents)) {
          offenders.push(`${file}: matched ${pattern}`)
        }
      }
    }
    expect(offenders).toEqual([])
  })

  it('registers only advisory serviceNotes IPC channels', () => {
    const handlerPath = path.resolve(__dirname, '../../../../src/main/ipc/handlers/serviceNotes.ts')
    const contents = fs.readFileSync(handlerPath, 'utf-8')
    expect(contents).toMatch(/serviceNotes:getCurrent/)
    expect(contents).toMatch(/serviceNotes:accept/)
    expect(contents).toMatch(/serviceNotes:regenerateSection/)
    expect(contents).toMatch(/serviceNotes:exportMarkdown/)
    expect(contents).toMatch(/serviceNotes:cancel/)
    expect(contents).not.toMatch(/serviceEvents:startRun/)
    expect(contents).not.toMatch(/lyricTracking:bindLiveSong/)
    expect(contents).not.toMatch(/liveProvisionalEnabled\s*=\s*true/)
  })
})
