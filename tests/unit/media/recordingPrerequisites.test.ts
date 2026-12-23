import { ipcMain } from 'electron'
import { registerRecordingLyricsHandler } from '../../../src/main/ipc/handlers/recordingLyrics'
import { probeOcr, requireEnglishOcr } from '../../../src/media/recordingMethods'

const mockWindow = { webContents: { mainFrame: {} } }
const mockExec = jest.fn()
jest.mock('node:child_process', () => ({
  ...jest.requireActual('node:child_process'),
  execFile: Object.assign(jest.fn(), {
    [Symbol.for('nodejs.util.promisify.custom')]: (...args: unknown[]) => mockExec(...args)
  })
}))
jest.mock('electron', () => ({ ipcMain: { handle: jest.fn(), on: jest.fn() } }))
jest.mock('../../../src/main/windowManager', () => ({ getMainWindow: () => mockWindow }))
jest.mock('../../../src/main/transcription/recordingLyricsHost', () => ({}))
jest.mock('../../../src/main/ipc/handlers/discoverLyrics', () => ({}))
jest.mock('../../../src/main/ipc/handlers/lyricWebSearch', () => ({
  registerLyricWebSearch: jest.fn()
}))
jest.mock('../../../src/media/ffmpegService', () => ({ resolveFfmpegPath: async () => '/ffmpeg' }))
beforeEach(() => jest.clearAllMocks())
it('checks English data, missing executable, timeout and cancellation separately', async () => {
  mockExec
    .mockResolvedValueOnce({ stdout: 'osd\r\neng\r\n' })
    .mockResolvedValueOnce({ stdout: 'osd\n' })
    .mockRejectedValueOnce({ code: 'ENOENT' })
    .mockRejectedValueOnce({ code: 'ETIMEDOUT' })
    .mockRejectedValueOnce(Error('abort'))
  expect(await probeOcr()).toBe('ready')
  await expect(requireEnglishOcr()).rejects.toThrow('eng.traineddata')
  expect(await probeOcr()).toBe('missing')
  expect(await probeOcr()).toBe('failed')
  await expect(probeOcr(AbortSignal.abort(Error('cancelled')))).rejects.toThrow('cancelled')
})
it('only runs recording probes for the main frame', async () => {
  registerRecordingLyricsHandler()
  const probe = (ipcMain.handle as jest.Mock).mock.calls.find(
    ([key]) => key === 'songs:recordingTools'
  )[1]
  const sender = mockWindow.webContents
  expect(() => probe({ sender: {}, senderFrame: sender.mainFrame })).toThrow('main window')
  expect(() => probe({ sender, senderFrame: {} })).toThrow('main window')
  expect(mockExec).not.toHaveBeenCalled()
  mockExec.mockResolvedValue({ stdout: 'eng' })
  await expect(probe({ sender, senderFrame: sender.mainFrame })).resolves.toMatchObject({
    youtube: true,
    ocr: true,
    ffmpeg: true
  })
})
