import { ipcMain } from 'electron'
import { registerIpcHandlers } from '../../src/main/ipc/registerIpcHandlers'

jest.mock('electron', () => ({
  ipcMain: {
    handle: jest.fn(),
    on: jest.fn()
  },
  BrowserWindow: {
    getAllWindows: () => []
  },
  dialog: {
    showOpenDialog: jest.fn()
  },
  screen: {
    getAllDisplays: jest.fn(),
    getPrimaryDisplay: jest.fn(),
    on: jest.fn()
  },
  app: {
    once: jest.fn(),
    getPath: jest.fn(() => '/tmp/versai-test-userData'),
    getVersion: jest.fn(() => '0.0.0'),
    isPackaged: false
  }
}))

jest.mock('../../src/main/store', () => ({
  getAppSettings: () => ({
    audioVadEnabled: true,
    audioVadSensitivity: 0.35
  }),
  updateAppSettings: jest.fn()
}))

const mockSender = { id: 1, mainFrame: {}, isDestroyed: () => false }
jest.mock('../../src/main/windowManager', () => ({
  getMainWindow: () => ({
    isDestroyed: () => false,
    webContents: mockSender
  })
}))

jest.mock('../../src/main/entitlements/entitlementService', () => {
  const actual = jest.requireActual('../../src/main/entitlements/entitlementService')
  return {
    ...actual,
    subscribeEntitlementSnapshot: jest.fn(() => () => undefined),
    getEntitlementSnapshot: jest.fn(() => ({
      resolveGeneration: 0,
      providerKind: 'core',
      context: {
        accountId: null,
        organizationId: null,
        locationId: null,
        deviceId: null
      },
      catalogueRevision: 'core@1',
      product: { productId: 'product:core-free', displayName: 'Core', lifecycle: 'core' },
      status: 'ready',
      errorCode: null,
      errorDetail: null,
      issuedAtMs: null,
      refreshAtMs: null,
      expiresAtMs: null,
      offlineValidUntilMs: null,
      decisions: {},
      usageObservations: []
    }))
  }
})

describe('IPC Handlers Registration', () => {
  beforeEach(() => {
    jest.clearAllMocks()
  })

  it('restricts person lookup and cluster review to the operator frame and explicit changes', async () => {
    registerIpcHandlers()
    const event = { sender: mockSender, senderFrame: mockSender.mainFrame }
    const input = {
      serviceRunId: 'run',
      diarizationRunId: 'analysis',
      clusterId: 'one',
      expectedAssignmentId: null,
      expectedPersonId: null,
      change: { kind: 'create', displayName: 'Alex' }
    }
    for (const action of [
      'listPersons',
      'reviewClusterIdentity',
      'grantConsent',
      'changeDirectoryPerson'
    ]) {
      const handle = (ipcMain.handle as jest.Mock).mock.calls.find(
        ([key]) => key === 'speakerIdentity:' + action
      )![1]
      expect(await handle({ ...event, senderFrame: {} }, input)).toMatchObject({
        success: false,
        error: { message: 'Unauthorized' }
      })
      if (action === 'changeDirectoryPerson') {
        const source = {
          id: 'a',
          displayName: 'Alex',
          status: 'ACTIVE',
          updatedAt: new Date(),
          role: 'host',
          deletionGeneration: 0
        }
        const keep = { ...source, id: 'b' }
        for (const change of [
          { kind: 'merge', source, keep },
          { kind: 'merge', source, keep, confirmed: true, consent: true },
          { kind: 'rename', source, name: 'unknown' }
        ]) {
          expect(await handle(event, change)).toMatchObject({ success: false })
        }
      }
      if (action === 'reviewClusterIdentity') {
        for (const change of [
          { ...input.change, consent: true },
          { kind: 'create', displayName: '  ' },
          { kind: 'link', personId: '' },
          { kind: 'unlink', personId: 'p' }
        ]) {
          expect(await handle(event, { ...input, change })).toMatchObject({ success: false })
        }
      }
    }
  })

  it('rejects invalid live preferences and changes from other frames', async () => {
    registerIpcHandlers()
    const handle = (ipcMain.handle as jest.Mock).mock.calls.find(
      ([key]) => key === 'settings:update'
    )![1]
    const event = { sender: mockSender, senderFrame: mockSender.mainFrame }
    const { updateAppSettings } = await import('../../src/main/store')
    for (const patch of [
      { lyricTrackingEnabled: 1 },
      { clearKeys: [['voiceNavigationCuesEnabled']] },
      { automationLevel: 'auto_display_scripture' },
      { voiceNavigationCuesEnabled: 'true' }
    ]) {
      expect(await handle(event, patch)).toMatchObject({ success: false })
    }
    expect(
      await handle({ ...event, senderFrame: {} }, { voiceNavigationCuesEnabled: true })
    ).toMatchObject({ success: false })
    expect(updateAppSettings).not.toHaveBeenCalled()
  })

  it('restricts speaker consent to a boolean from the operator frame', async () => {
    registerIpcHandlers()
    const handle = (ipcMain.handle as jest.Mock).mock.calls.find(
      ([key]) => key === 'settings:update'
    )![1]
    const event = { sender: mockSender, senderFrame: mockSender.mainFrame }
    const { updateAppSettings } = await import('../../src/main/store')
    expect(
      await handle({ ...event, senderFrame: {} }, { speakerDetectionEnabled: true })
    ).toMatchObject({ success: false })
    expect(await handle(event, { speakerDetectionEnabled: 'yes' })).toMatchObject({
      success: false
    })
    expect(await handle(event, { clearKeys: ['speakerDetectionEnabled'] })).toMatchObject({
      success: false
    })
    expect(updateAppSettings).not.toHaveBeenCalled()
    for (const speakerDetectionEnabled of [true, false]) {
      expect(await handle(event, { speakerDetectionEnabled })).toMatchObject({ success: true })
      expect(updateAppSettings).toHaveBeenLastCalledWith({ speakerDetectionEnabled })
    }
  })

  it('should register all expected handlers', () => {
    registerIpcHandlers()

    const expectedHandlers = [
      'get-config',
      'fs:selectDirectory',
      'display:getScreens',
      'display:getPrimaryScreen',
      'settings:get',
      'settings:update',
      'app:checkForUpdates',
      'app:downloadUpdate',
      'app:installUpdate',
      'shell:openExternal',
      'project:open',
      'project:autosave',
      'project:autosave:probe',
      'project:autosave:discard',
      'audio:get-stats',
      'audio:get-vad-snapshot',
      'audio:reset-vad-session',
      'audio:set-consumer-paused',
      'transcription:start',
      'transcription:stop',
      'transcription:get-status',
      'transcription:get-stabilized',
      'transcription:update-context',
      'transcription:get-context',
      'serviceEvents:startRun',
      'serviceEvents:endRun',
      'serviceEvents:discardRun',
      'serviceEvents:append',
      'serviceEvents:appendBatch',
      'serviceEvents:getOpenRun',
      'serviceEvents:list',
      'serviceClock:getSnapshot',
      'serviceClock:listMappings',
      'serviceClock:appendMapping',
      'serviceClock:closeMapping',
      'recording:start',
      'recording:stop',
      'recording:status',
      'recording:list',
      'recording:wipe',
      'recording:prune',
      'recording:addMappingSegment',
      'recording:recordDiscontinuity',
      'ndi:getStatus',
      'ndi:applySettings',
      'ndi:start',
      'ndi:stop',
      'entitlements:getSnapshot',
      'entitlements:refresh',
      'entitlements:setContext',
      'entitlements:selectProvider',
      'entitlements:setFixtureScenario',
      'entitlements:getProviderKind',
      'entitlements:fixturesAllowed'
    ]

    const registered = (ipcMain.handle as jest.Mock).mock.calls.map((call) => call[0])
    expectedHandlers.forEach((handler) => {
      expect(registered).toContain(handler)
    })
  })
})
