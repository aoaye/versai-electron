jest.mock('../../src/db/db', () => ({
  isDatabaseInitialized: jest.fn()
}))

jest.mock('../../src/db/repositories/bibleRepository', () => ({
  getInstalledBibles: jest.fn()
}))

jest.mock('../../src/db/migrateCanonicalVerses', () => ({
  backfillTranslation: jest.fn(),
  DEFAULT_BACKFILL_BATCH_SIZE: 500,
  getBackfillStatus: jest.fn(() => [])
}))

jest.mock('../../src/main/windowManager', () => ({
  getMainWindow: jest.fn(() => null)
}))

import { isDatabaseInitialized } from '../../src/db/db'
import { getInstalledBibles } from '../../src/db/repositories/bibleRepository'
import { startCanonicalBackfill } from '../../src/main/canonicalBackfillDriver'

const isReady = isDatabaseInitialized as jest.MockedFunction<typeof isDatabaseInitialized>
const getInstalled = getInstalledBibles as jest.MockedFunction<typeof getInstalledBibles>

describe('startCanonicalBackfill', () => {
  beforeEach(() => {
    jest.clearAllMocks()
  })

  it('does not query translations when the database is not initialized', async () => {
    isReady.mockReturnValue(false)

    startCanonicalBackfill()
    await Promise.resolve()

    expect(getInstalled).not.toHaveBeenCalled()
  })

  it('queries installed translations when the database is ready', async () => {
    isReady.mockReturnValue(true)
    getInstalled.mockResolvedValue([])

    startCanonicalBackfill()
    await Promise.resolve()
    await Promise.resolve()

    expect(getInstalled).toHaveBeenCalledTimes(1)
  })
})
