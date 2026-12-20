import { app, ipcMain, shell } from 'electron'
import { createServer } from 'node:http'
import { mkdtemp, writeFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { getMainWindow } from '../../windowManager'
import { serializeSession, studioUpdate, type StudioSession } from '../../../shared/studio'
import type { NativeDeckDocument } from '../../../shared/slideDocuments/types'

export async function listenForDeck(
  deck: NativeDeckDocument,
  send: (before: NativeDeckDocument, next: NativeDeckDocument) => void
): Promise<{ bridge: { token: string; url: string }; close: () => void }> {
  const token = randomUUID()
  const server = createServer({ requestTimeout: 10000 }, (req, res) => {
    if (
      req.headers.origin ||
      req.url !== '/deck' ||
      req.method !== 'POST' ||
      req.headers.authorization !== 'Bearer ' + token
    ) {
      res.writeHead(403).end()
      return
    }
    const chunks: Buffer[] = []
    let bytes = 0
    req.on('data', (chunk: Buffer) => {
      bytes += chunk.length
      if (bytes > 8 * 1024 * 1024) req.destroy()
      else chunks.push(chunk)
    })
    req.on('end', () => {
      try {
        const next = studioUpdate(deck, JSON.parse(Buffer.concat(chunks).toString()))
        if (!next) throw Error()
        send(deck, next)
        deck = next
        res.writeHead(202).end()
      } catch {
        res.writeHead(400).end()
      }
    })
  })
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', resolve)
  })
  const address = server.address()
  if (!address || typeof address === 'string') throw Error('Missing Studio address')
  return {
    bridge: { url: 'http://127.0.0.1:' + address.port + '/deck', token },
    close: () => {
      server.close()
      server.closeAllConnections()
    }
  }
}
function available(): boolean {
  return (
    process.env.VERSAI_STUDIO_ENABLED === '1' &&
    !!app.getApplicationNameForProtocol('versai-studio://open')
  )
}
export function registerStudioHandlers(): void {
  ipcMain.handle('studio:available', available)
  ipcMain.handle('studio:open', async ({ sender, senderFrame }, session: StudioSession) => {
    if (sender !== getMainWindow()?.webContents || senderFrame !== sender.mainFrame || !available())
      throw Error('Studio unavailable')
    const json = serializeSession(session)
    const dir = await mkdtemp(join(app.getPath('temp'), 'versai-studio-'))
    const file = join(dir, 'session.json')
    let listener: Awaited<ReturnType<typeof listenForDeck>> | undefined
    const cleanup = (): void => {
      clearTimeout(timer)
      sender.removeListener('destroyed', cleanup)
      app.removeListener('will-quit', cleanup)
      listener?.close()
      void rm(dir, { recursive: true, force: true }).catch(() => {})
    }
    const timer = setTimeout(cleanup, 30 * 60 * 1000)
    sender.once('destroyed', cleanup)
    app.once('will-quit', cleanup)
    try {
      if (session.deck)
        listener = await listenForDeck(session.deck, (before, next) =>
          sender.send('studio:deck', before, next)
        )
      await writeFile(
        file,
        listener ? JSON.stringify({ ...session, bridge: listener.bridge }) : json,
        { mode: 0o600 }
      )
      await shell.openExternal('versai-studio://open?bundle=' + encodeURIComponent(file))
    } catch (error) {
      cleanup()
      throw error
    }
  })
}
