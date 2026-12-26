import { registerLyricWebSearch } from './lyricWebSearch'
import { withLinkedRecording } from '../../../media/linkedRecording'
import { recordingAudioLyrics } from '../../transcription/recordingLyricsHost'
import { discoverLyrics } from './discoverLyrics'
import { classifyRecordingLink } from '../../../shared/recordingLink'
import { extractFirst, recordingTools, requireEnglishOcr } from '../../../media/recordingMethods'
import { getYtDlpStatus, installYtDlp, removeYtDlp } from '../../tools/ytDlpManager'
import { dialog, ipcMain } from 'electron'
import { getMainWindow } from '../../windowManager'
import {
  localRecordingLyrics,
  youtubeCaptionLyrics,
  withYoutubeRecording
} from '../../../media/recordingLyrics'
import type { RecordingLyrics } from '../../../shared/songModel/prepareLyrics'

export function registerRecordingLyricsHandler(): void {
  ipcMain.handle('songs:recordingTools', (event) => {
    const main = getMainWindow()?.webContents
    if (!main || event.sender !== main || event.senderFrame !== main.mainFrame)
      throw Error('Open the song editor in the main window.')
    return recordingTools()
  })
  ipcMain.handle('songs:ytDlpStatus', (event) => {
    const main = getMainWindow()?.webContents
    if (!main || event.sender !== main || event.senderFrame !== main.mainFrame)
      throw Error('Open the song editor in the main window.')
    return getYtDlpStatus()
  })
  ipcMain.handle('songs:installYtDlp', (event) => {
    const main = getMainWindow()?.webContents
    if (!main || event.sender !== main || event.senderFrame !== main.mainFrame)
      throw Error('Open the song editor in the main window.')
    return installYtDlp()
  })
  ipcMain.handle('songs:removeYtDlp', (event) => {
    const main = getMainWindow()?.webContents
    if (!main || event.sender !== main || event.senderFrame !== main.mainFrame)
      throw Error('Open the song editor in the main window.')
    return removeYtDlp()
  })
  ipcMain.handle('songs:searchOnlineLyrics', (event, title, artist, evidence) => {
    const main = getMainWindow()?.webContents
    if (!main || event.sender !== main || event.senderFrame !== main.mainFrame)
      throw new Error('Open the song editor in the main window.')
    return discoverLyrics(title, artist, evidence)
  })
  registerLyricWebSearch()
  let active: { id: string; controller: AbortController } | null = null
  ipcMain.on('songs:cancelRecordingLyrics', (event, id) => {
    if (active && active.id === id && event.sender === getMainWindow()?.webContents)
      active.controller.abort()
  })
  ipcMain.handle(
    'songs:recordingLyrics',
    async (event, request): Promise<RecordingLyrics | null> => {
      const win = getMainWindow()
      if (
        !win ||
        event.sender !== win.webContents ||
        event.senderFrame !== win.webContents.mainFrame
      )
        throw new Error('Open the song editor in the main window.')
      if (active) throw new Error('Another recording import is running.')
      if (typeof request?.id !== 'string') throw new Error('Missing recording request ID.')
      const controller = new AbortController()
      active = { id: request.id, controller }
      try {
        const { signal } = controller
        const method =
          (
            { youtube: 'captions', 'youtube-audio': 'audio', 'youtube-screen': 'ocr' } as Record<
              string,
              string
            >
          )[request.method] ?? request.method
        if (method !== 'auto' && method !== 'captions' && method !== 'ocr' && method !== 'audio')
          throw Error('Unknown recording import method.')
        const link = request.url || request.mediaUrl
        const video = (file: string): Promise<RecordingLyrics> =>
          localRecordingLyrics(file, 'ocr', signal, request.brightText === true, request.region)
        const audio = (file: string): Promise<RecordingLyrics> => recordingAudioLyrics(file, signal)
        const source = link ? classifyRecordingLink(link) : null
        if (source === 'invalid') throw Error('Enter a YouTube video or direct HTTPS media link.')
        if (source === 'youtube') {
          return await extractFirst(
            method === 'auto' ? ['captions', 'ocr', 'audio'] : [method],
            signal,
            async (kind) => {
              if (kind === 'captions')
                return youtubeCaptionLyrics(link, request.language || 'en', signal)
              if (kind === 'ocr') await requireEnglishOcr(signal)
              return withYoutubeRecording(
                link,
                signal,
                kind === 'ocr' ? 'video' : 'audio',
                kind === 'ocr' ? video : audio
              )
            }
          )
        }
        if (request.url) throw Error('Enter a YouTube video link.')
        const read = (file: string): Promise<RecordingLyrics> =>
          extractFirst(
            /\.(srt|vtt)$/i.test(file)
              ? ['captions']
              : method !== 'auto'
                ? [method]
                : /\.(wav|mp3|m4a|aiff|aac|flac|ogg|opus)$/i.test(file)
                  ? ['audio']
                  : ['captions', 'ocr', 'audio'],
            signal,
            (kind) =>
              kind === 'audio'
                ? audio(file)
                : kind === 'ocr'
                  ? video(file)
                  : localRecordingLyrics(
                      file,
                      'captions',
                      signal,
                      false,
                      'full',
                      request.captionTrack
                    )
          )
        if (request.mediaUrl) {
          const imported = await withLinkedRecording(request.mediaUrl, controller.signal, read)
          const remote = new URL(request.mediaUrl)
          if (!remote.search && !/\.(?:vtt|srt)$/i.test(remote.pathname))
            imported.mediaUrl = request.mediaUrl
          return imported
        }
        const result = await dialog.showOpenDialog(win, {
          properties: ['openFile'],
          filters: [
            {
              name: 'Recording or captions',
              extensions: [
                'wav',
                'mp3',
                'm4a',
                'aac',
                'flac',
                'ogg',
                'opus',
                'aiff',
                'mkv',
                'webm',
                'mov',
                'mp4',
                'm4v',
                'vtt',
                'srt'
              ]
            }
          ]
        })
        controller.signal.throwIfAborted()
        if (result.canceled || !result.filePaths[0]) return null
        const imported = await read(result.filePaths[0])
        if (!/\.(?:vtt|srt)$/i.test(result.filePaths[0]))
          imported.playbackPath = result.filePaths[0]
        return imported
      } finally {
        active = null
      }
    }
  )
}
