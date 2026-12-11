import { registerLyricWebSearch } from './lyricWebSearch'
import { withLinkedRecording } from '../../../media/linkedRecording'
import { recordingAudioLyrics } from '../../transcription/recordingLyricsHost'
import { searchOnlineLyrics } from '../../../media/onlineLyrics'
import { dialog, ipcMain } from 'electron'
import { getMainWindow } from '../../windowManager'
import {
  localRecordingLyrics,
  youtubeCaptionLyrics,
  withYoutubeRecording
} from '../../../media/recordingLyrics'
import type { RecordingLyrics } from '../../../shared/songModel/prepareLyrics'

export function registerRecordingLyricsHandler(): void {
  ipcMain.handle('songs:searchOnlineLyrics', (event, title, artist) => {
    const main = getMainWindow()?.webContents
    if (!main || event.sender !== main || event.senderFrame !== main.mainFrame)
      throw new Error('Open the song editor in the main window.')
    return searchOnlineLyrics(title, artist)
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
        if (request?.method === 'youtube-audio')
          return await withYoutubeRecording(request.url, controller.signal, 'audio', (file) =>
            recordingAudioLyrics(file, controller.signal)
          )
        if (request?.method === 'youtube-screen')
          return await withYoutubeRecording(request.url, controller.signal, 'video', (file) =>
            localRecordingLyrics(
              file,
              'ocr',
              controller.signal,
              request.brightText === true,
              request.region
            )
          )
        if (request?.method === 'youtube')
          return await youtubeCaptionLyrics(request.url, request.language, controller.signal)
        if (!['captions', 'ocr', 'audio'].includes(request?.method))
          throw new Error('Unknown recording import method.')
        const read = (file: string): Promise<RecordingLyrics> =>
          request.method === 'audio'
            ? recordingAudioLyrics(file, controller.signal)
            : localRecordingLyrics(
                file,
                request.method,
                controller.signal,
                request.brightText === true,
                request.region,
                request.captionTrack
              )
        if (request.mediaUrl) {
          const imported = await withLinkedRecording(request.mediaUrl, controller.signal, read)
          if (!/\.(?:vtt|srt)$/i.test(new URL(request.mediaUrl).pathname))
            imported.mediaUrl = request.mediaUrl
          return imported
        }
        const result = await dialog.showOpenDialog(win, {
          properties: ['openFile'],
          filters: [
            {
              name: request.method === 'audio' ? 'Audio or video' : 'Video or captions',
              extensions:
                request.method === 'audio'
                  ? ['wav', 'mp3', 'm4a', 'aac', 'flac', 'ogg', 'opus', 'mkv', 'webm', 'mov', 'mp4']
                  : ['vtt', 'srt', 'mp4', 'mkv', 'mov', 'webm', 'm4v']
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
