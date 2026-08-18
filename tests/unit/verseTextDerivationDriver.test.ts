jest.mock('../../src/db/db', () => ({
  isDatabaseInitialized: jest.fn()
}))

jest.mock('../../src/db/repositories/bibleRepository', () => ({
  getInstalledBibles: jest.fn()
}))

jest.mock('../../src/db/migrateVerseText', () => ({
  deriveTranslation: jest.fn(),
  DEFAULT_DERIVATION_BATCH_SIZE: 500
}))

import { isDatabaseInitialized } from '../../src/db/db'
import { getInstalledBibles } from '../../src/db/repositories/bibleRepository'
import { startVerseTextDerivation } from '../../src/main/verseTextDerivationDriver'

const isReady = isDatabaseInitialized as jest.MockedFunction<typeof isDatabaseInitialized>
const getInstalled = getInstalledBibles as jest.MockedFunction<typeof getInstalledBibles>

describe('startVerseTextDerivation', () => {
  beforeEach(() => {
    jest.clearAllMocks()
  })

  it('does not query translations when the database is not initialized', async () => {
    isReady.mockReturnValue(false)

    startVerseTextDerivation()
    await Promise.resolve()

    expect(getInstalled).not.toHaveBeenCalled()
  })

  it('queries installed translations when the database is ready', async () => {
    isReady.mockReturnValue(true)
    getInstalled.mockResolvedValue([])

    startVerseTextDerivation()
    await Promise.resolve()
    await Promise.resolve()

    expect(getInstalled).toHaveBeenCalledTimes(1)
  })
})
