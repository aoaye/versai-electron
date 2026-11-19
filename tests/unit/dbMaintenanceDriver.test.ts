jest.mock('../../src/db/db', () => ({
  isDatabaseInitialized: jest.fn(),
  runCanonicalBibleVersesCleanupWithLogging: jest.fn()
}))

jest.mock('../../src/db/migrateSongsCanonical', () => ({
  migrateSongsCanonicalBatch: jest.fn()
}))

jest.mock('../../src/db/songFts', () => ({
  ensureSongsFtsReady: jest.fn()
}))

jest.mock('../../src/db/scriptureFts', () => ({
  ensureScriptureFtsReady: jest.fn()
}))

jest.mock('../../src/db/archiveFts', () => ({
  ensureArchiveChunksFtsReady: jest.fn()
}))

import { isDatabaseInitialized, runCanonicalBibleVersesCleanupWithLogging } from '../../src/db/db'
import { migrateSongsCanonicalBatch } from '../../src/db/migrateSongsCanonical'
import { ensureSongsFtsReady } from '../../src/db/songFts'
import { ensureScriptureFtsReady } from '../../src/db/scriptureFts'
import { ensureArchiveChunksFtsReady } from '../../src/db/archiveFts'
import {
  awaitDeferredDbMaintenanceForTests,
  resetDeferredDbMaintenanceForTests,
  startDeferredDbMaintenance
} from '../../src/main/dbMaintenanceDriver'

const isReady = isDatabaseInitialized as jest.MockedFunction<typeof isDatabaseInitialized>
const cleanupMock = runCanonicalBibleVersesCleanupWithLogging as jest.MockedFunction<
  typeof runCanonicalBibleVersesCleanupWithLogging
>
const migrateBatchMock = migrateSongsCanonicalBatch as jest.MockedFunction<
  typeof migrateSongsCanonicalBatch
>
const songsFtsMock = ensureSongsFtsReady as jest.MockedFunction<typeof ensureSongsFtsReady>
const scriptureFtsMock = ensureScriptureFtsReady as jest.MockedFunction<
  typeof ensureScriptureFtsReady
>
const archiveFtsMock = ensureArchiveChunksFtsReady as jest.MockedFunction<
  typeof ensureArchiveChunksFtsReady
>

describe('startDeferredDbMaintenance', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    resetDeferredDbMaintenanceForTests()
  })

  it('skips maintenance when the database is not initialized', async () => {
    isReady.mockReturnValue(false)
    startDeferredDbMaintenance()
    await awaitDeferredDbMaintenanceForTests()

    expect(cleanupMock).not.toHaveBeenCalled()
    expect(migrateBatchMock).not.toHaveBeenCalled()
    expect(songsFtsMock).not.toHaveBeenCalled()
    expect(scriptureFtsMock).not.toHaveBeenCalled()
    expect(archiveFtsMock).not.toHaveBeenCalled()
  })

  it('runs cleanup, batched song migration, and FTS checks yielding between steps', async () => {
    isReady.mockReturnValue(true)
    migrateBatchMock
      .mockReturnValueOnce({ migrated: 2, complete: false })
      .mockReturnValueOnce({ migrated: 1, complete: true })

    startDeferredDbMaintenance()
    // Should not execute synchronously on the caller's tick
    expect(cleanupMock).not.toHaveBeenCalled()

    await awaitDeferredDbMaintenanceForTests()

    expect(cleanupMock).toHaveBeenCalledTimes(1)
    expect(migrateBatchMock).toHaveBeenCalledTimes(2)
    expect(songsFtsMock).toHaveBeenCalledTimes(1)
    expect(scriptureFtsMock).toHaveBeenCalledTimes(1)
    expect(archiveFtsMock).toHaveBeenCalledTimes(1)
  })

  it('continues remaining maintenance stages if one FTS check throws', async () => {
    const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => undefined)
    isReady.mockReturnValue(true)
    migrateBatchMock.mockReturnValue({ migrated: 0, complete: true })
    songsFtsMock.mockImplementation(() => {
      throw new Error('songs fts busy')
    })

    try {
      startDeferredDbMaintenance()
      await awaitDeferredDbMaintenanceForTests()

      expect(scriptureFtsMock).toHaveBeenCalledTimes(1)
      expect(archiveFtsMock).toHaveBeenCalledTimes(1)
    } finally {
      warnSpy.mockRestore()
    }
  })
})
