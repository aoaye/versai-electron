import {
  MidiControlService,
  resetMidiControlServiceForTests
} from '../../../src/main/midiControl/midiControlService'
import type { MidiControlProfile } from '../../../src/shared/midiControl'

describe('MidiControlService learn + dispatch (VRS-234)', () => {
  beforeEach(() => {
    resetMidiControlServiceForTests()
  })

  it('requires confirm before a mapping exists and never learns MTC', async () => {
    const service = new MidiControlService()
    service.replaceProfileForTests({
      version: 1,
      enabled: true,
      devices: [],
      mappings: []
    })
    service.applySettingsEnabled(true)
    service.startLearn()

    const mtc = await service.ingest({
      bindingId: 'b1',
      portId: 'p1',
      nameHint: 'Pad',
      manufacturerHint: null,
      bytes: [0xf1, 0x01],
      nowMs: 1
    })
    expect(mtc.reason).toBe('mtc')
    expect(service.getPendingLearnCapture()).toBeNull()

    const note = await service.ingest({
      bindingId: 'b1',
      portId: 'p1',
      nameHint: 'Pad',
      manufacturerHint: null,
      bytes: [0x90, 60, 100],
      nowMs: 2
    })
    expect(note.learnCapture?.message.kind).toBe('note_on')
    expect(service.getProfile().mappings).toHaveLength(0)

    // Avoid disk write in unit test by swapping confirmLearn path via replace after manual append.
    // confirmLearn persists — stub by calling private flow through replace after building mapping.
    const capture = service.getPendingLearnCapture()
    expect(capture).not.toBeNull()

    // Simulate confirm without Electron app userData by constructing profile.
    const confirmed: MidiControlProfile = {
      version: 1,
      enabled: true,
      devices: [
        {
          bindingId: 'b1',
          role: 'input',
          nameHint: 'Pad',
          manufacturerHint: null,
          lastPortId: 'p1',
          matchState: 'bound'
        }
      ],
      mappings: [
        {
          mappingId: 'm1',
          bindingId: 'b1',
          filter: { kinds: ['note_on'], channels: [1], data1Min: 60, data1Max: 60 },
          commandId: 'live.next',
          targetKind: 'none',
          targetId: null
        }
      ]
    }
    service.cancelLearn()
    service.replaceProfileForTests(confirmed)

    const dispatch = await service.ingest({
      bindingId: 'b1',
      portId: 'p1',
      nameHint: 'Pad',
      manufacturerHint: null,
      bytes: [0x90, 60, 100],
      nowMs: 10
    })
    expect(dispatch.dispatched).toHaveLength(1)
    expect(dispatch.dispatched[0].result.ok).toBe(false)
    if (!dispatch.dispatched[0].result.ok) {
      expect(dispatch.dispatched[0].result.code).toBe('renderer_unavailable')
    }
  })

  it('ignores unbound devices even when messages match filters', async () => {
    const service = new MidiControlService()
    service.applySettingsEnabled(true)
    service.replaceProfileForTests({
      version: 1,
      enabled: true,
      devices: [
        {
          bindingId: 'b1',
          role: 'input',
          nameHint: 'Pad',
          manufacturerHint: null,
          lastPortId: null,
          matchState: 'unbound'
        }
      ],
      mappings: [
        {
          mappingId: 'm1',
          bindingId: 'b1',
          filter: { kinds: ['note_on'], channels: [], data1Min: 60, data1Max: 60 },
          commandId: 'live.next',
          targetKind: 'none',
          targetId: null
        }
      ]
    })
    const result = await service.ingest({
      bindingId: 'b1',
      portId: 'p1',
      nameHint: 'Pad',
      manufacturerHint: null,
      bytes: [0x90, 60, 100],
      nowMs: 1
    })
    expect(result.reason).toBe('unbound')
    expect(result.dispatched).toHaveLength(0)
  })

  it('suppresses feedback echoes and leaves renamed ports unbound until attach', async () => {
    const service = new MidiControlService()
    service.applySettingsEnabled(true)
    service.replaceProfileForTests({
      version: 1,
      enabled: true,
      devices: [
        {
          bindingId: 'b1',
          role: 'input',
          nameHint: 'Pad',
          manufacturerHint: null,
          lastPortId: 'p1',
          matchState: 'bound'
        }
      ],
      mappings: [
        {
          mappingId: 'm1',
          bindingId: 'b1',
          filter: { kinds: ['cc'], channels: [1], data1Min: 7, data1Max: 7 },
          commandId: 'live.next',
          targetKind: 'none',
          targetId: null,
          ccPolicy: { debounceMs: 0, hysteresis: 0, edge: 'any' }
        }
      ]
    })

    service.recordFeedbackStampForTests({
      bindingId: 'b1',
      bytes: [0xb0, 7, 64],
      stateAtMs: 1000
    })
    const echo = await service.ingest({
      bindingId: 'b1',
      portId: 'p1',
      nameHint: 'Pad',
      manufacturerHint: null,
      bytes: [0xb0, 7, 64],
      nowMs: 1010
    })
    expect(echo.reason).toBe('echo')
    expect(echo.dispatched).toHaveLength(0)

    await service.syncPorts([{ portId: 'p2', name: 'Pad', manufacturer: null, role: 'input' }])
    expect(service.getProfile().devices[0].matchState).toBe('unbound')

    await service.attachDevice({ bindingId: 'b1', portId: 'p2', nameHint: 'Pad' })
    expect(service.getProfile().devices[0].matchState).toBe('bound')
    expect(service.getProfile().devices[0].lastPortId).toBe('p2')
  })

  it('emits stamped feedbackOut bytes when mapping declares feedback', async () => {
    const service = new MidiControlService()
    service.applySettingsEnabled(true)
    service.replaceProfileForTests({
      version: 1,
      enabled: true,
      devices: [
        {
          bindingId: 'b1',
          role: 'input',
          nameHint: 'Pad',
          manufacturerHint: null,
          lastPortId: 'p1',
          matchState: 'bound'
        }
      ],
      mappings: [
        {
          mappingId: 'm1',
          bindingId: 'b1',
          filter: { kinds: ['note_on'], channels: [1], data1Min: 60, data1Max: 60 },
          commandId: 'live.next',
          targetKind: 'none',
          targetId: null,
          feedbackEventId: 'feedback.automation_available',
          feedbackOut: { kind: 'cc', channel: 1, data1: 7 },
          feedbackOutputPortId: 'out-1'
        }
      ]
    })
    const result = await service.ingest({
      bindingId: 'b1',
      portId: 'p1',
      nameHint: 'Pad',
      manufacturerHint: null,
      bytes: [0x90, 60, 100],
      nowMs: 50
    })
    expect(result.feedbackOut).toHaveLength(1)
    expect(result.feedbackOut[0].outputPortId).toBe('out-1')
    expect(result.feedbackOut[0].bytes[0] & 0xf0).toBe(0xb0)
    const echo = await service.ingest({
      bindingId: 'b1',
      portId: 'p1',
      nameHint: 'Pad',
      manufacturerHint: null,
      bytes: result.feedbackOut[0].bytes,
      nowMs: 60
    })
    expect(echo.reason).toBe('echo')
  })
})
