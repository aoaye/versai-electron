/** @jest-environment node */
import { listenForDeck } from '../../../src/main/ipc/handlers/studio'
import { serializeSession, studioClipboard } from '../../../src/shared/studio'
import {
  applyCommand,
  invertCommand,
  type NativeDeckDocument
} from '../../../src/shared/slideDocuments'
jest.mock('../../../src/main/windowManager', () => ({}))
jest.mock('electron', () => ({}))
const deck: NativeDeckDocument = {
  schemaVersion: 2,
  referenceWidth: 1920,
  referenceHeight: 1080,
  slides: [{ id: 'one', elements: [] }]
}
test('session carries timed quotes, markers and native slides', () => {
  const line = { id: 'a', text: 'Quote', startServiceUs: 100 }
  const session = {
    version: 1 as const,
    deck,
    service: { runId: 'service', audio: null, transcript: [line], clips: [line] }
  }
  expect(JSON.parse(serializeSession(session))).toEqual(session)
  const fields = studioClipboard({ kind: 'quote', line })
  expect(fields['text/plain']).toBe(line.text)
  expect(JSON.parse(fields['web application/vnd.versai.layers+json'])).toEqual({
    version: 1,
    kind: 'quote',
    line
  })
})
test('Studio requires authentication and accepts only valid undoable edits', async () => {
  const send = jest.fn()
  const { bridge, close } = await listenForDeck(deck, send)
  const post = async (input: unknown, token = bridge.token): Promise<number> =>
    (
      await fetch(bridge.url, {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + token },
        body: JSON.stringify(input)
      })
    ).status
  try {
    expect(await post(deck, 'wrong')).toBe(403)
    expect(await post({})).toBe(400)
    const next = { ...deck, referenceWidth: 1280 }
    expect(await post(next)).toBe(202)
    expect(send).toHaveBeenCalledTimes(1)
    expect(send).toHaveBeenCalledWith(deck, next)
    const command = { type: 'replaceDeck' as const, document: next }
    expect(applyCommand(next, invertCommand(command, deck))).toEqual(deck)
  } finally {
    close()
  }
})
