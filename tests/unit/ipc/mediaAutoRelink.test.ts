import fs from 'fs/promises'
import os from 'os'
import path from 'path'

const handleHandlers = new Map<string, (...args: unknown[]) => Promise<unknown>>()
let userDataDir: string
const updateMediaMock = jest.fn()
const getAllMediaMock = jest.fn()

jest.mock('electron', () => ({
  ipcMain: {
    handle: (channel: string, fn: (...args: unknown[]) => Promise<unknown>) => {
      handleHandlers.set(channel, fn)
    }
  },
  dialog: { showOpenDialog: jest.fn() },
  app: { getPath: () => userDataDir }
}))

jest.mock('../../../src/db/repositories/mediaRepository', () => ({
  getAllMedia: (...args: unknown[]) => getAllMediaMock(...args),
  updateMedia: (...args: unknown[]) => updateMediaMock(...args),
  getFolderContents: jest.fn(),
  createFolder: jest.fn(),
  renameFolder: jest.fn(),
  deleteFolder: jest.fn(),
  getSubfolders: jest.fn(),
  getItemsInFolder: jest.fn(),
  getRecentMedia: jest.fn(),
  createMedia: jest.fn(),
  deleteMedia: jest.fn(),
  getMediaById: jest.fn(),
  searchMedia: jest.fn()
}))

jest.mock('../../../src/media/ffmpegService', () => ({
  processMediaFile: jest.fn().mockResolvedValue({
    metadata: { duration: 10, width: 1920, height: 1080 },
    thumbnailPath: null
  })
}))

jest.mock('../../../src/db/repositories/mediaTopology', () => ({
  topologyFieldsFromProbe: jest.fn(() => ({
    audioTopologyJson: null,
    contentFingerprint: null,
    audioProbeError: null
  }))
}))

jest.mock('../../../src/main/windowManager', () => ({ getMainWindow: () => null }))
import { registerMediaHandlers } from '../../../src/main/ipc/handlers/media'

describe('media:autoRelinkFolder IPC', () => {
  let tmpDir: string

  beforeEach(async () => {
    handleHandlers.clear()
    jest.clearAllMocks()
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'versai-relink-'))
    userDataDir = tmpDir
    registerMediaHandlers()
  })

  afterEach(async () => {
    await fs.rm(tmpDir, { recursive: true, force: true })
  })

  it('returns relinkedItems with id, oldPath, and newPath for matched missing media', async () => {
    const recoveredFile = path.join(tmpDir, 'hero-loop.mp4')
    await fs.writeFile(recoveredFile, 'dummy')
    const missingOldPath = path.join(tmpDir, 'nonexistent', 'hero-loop.mp4')

    getAllMediaMock.mockResolvedValue([
      {
        id: 'media-1',
        filePath: missingOldPath,
        mediaType: 'video',
        thumbnailPath: null,
        audioTopologyJson: null,
        contentFingerprint: null
      }
    ])

    const handler = handleHandlers.get('media:autoRelinkFolder')!
    const res = (await handler({}, tmpDir)) as {
      success: boolean
      data?: {
        relinkedCount: number
        relinkedItems?: Array<{ id: string; oldPath: string; newPath: string }>
      }
    }

    expect(res.success).toBe(true)
    expect(res.data?.relinkedCount).toBe(1)
    expect(res.data?.relinkedItems).toEqual([
      { id: 'media-1', oldPath: missingOldPath, newPath: recoveredFile }
    ])
    expect(updateMediaMock).toHaveBeenCalledWith(
      'media-1',
      expect.objectContaining({ filePath: recoveredFile })
    )
  })
})

it('accepts dropped paths with category and folder from the preload bridge and skips mismatched files', async () => {
  userDataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'versai-media-drop-'))
  try {
    registerMediaHandlers()
    const image = path.join(userDataDir, 'Cover.PNG')
    const document = path.join(userDataDir, 'Lyrics.txt')
    await fs.writeFile(image, 'fixture')
    await fs.writeFile(document, 'text')
    const handler = handleHandlers.get('media:importFromPaths')!
    const response = await handler({}, [image, document], 'image', 'folder-1')
    expect(response).toMatchObject({
      success: true,
      data: [{ mediaType: 'image', folderId: 'folder-1' }]
    })
  } finally {
    await fs.rm(userDataDir, { recursive: true, force: true })
  }
})
