import {
  buildArtNetDmxPacket,
  buildSacnDataPacket,
  channelsToBuffer,
  detectCrossProtocolUniverseAmbiguity,
  migrateLightingControlProfile,
  validateUniverse
} from '../../../src/shared/lightingControl'
import { LIGHTING_INTEGRATION_CAPABILITY } from '../../../src/shared/lightingControl'
import { buildCapabilityCatalogue } from '../../../src/shared/capabilities'

describe('Lighting validation + packets (VRS-235)', () => {
  it('rejects out-of-range and cross-protocol universe ambiguity', () => {
    expect(validateUniverse('artnet', -1)?.code).toBe('universe_out_of_range')
    expect(validateUniverse('sacn', 0)?.code).toBe('universe_out_of_range')
    expect(validateUniverse('artnet', 0)).toBeNull()
    expect(validateUniverse('sacn', 1)).toBeNull()
    expect(
      detectCrossProtocolUniverseAmbiguity([
        {
          endpointId: 'a',
          protocol: 'artnet',
          universe: 1,
          host: null,
          port: null,
          priority: 100,
          interfaceId: null,
          label: null
        },
        {
          endpointId: 'b',
          protocol: 'sacn',
          universe: 1,
          host: null,
          port: null,
          priority: 100,
          interfaceId: null,
          label: null
        }
      ])?.code
    ).toBe('cross_protocol_universe')
  })

  it('builds Art-Net and sACN packets with 512 channels', () => {
    const dmx = channelsToBuffer({ '1': 255 })
    const art = buildArtNetDmxPacket({ universe: 0, sequence: 1, physical: 0, dmx })
    expect(art[8]).toBe(0x00)
    expect(art[9]).toBe(0x50)
    expect(art[18]).toBe(255)
    const sacn = buildSacnDataPacket({
      universe: 1,
      sequence: 2,
      priority: 100,
      cid: new Uint8Array(16),
      sourceName: 'VersAI',
      dmx
    })
    expect(sacn.length).toBeGreaterThan(100)
  })

  it('migrates profiles and keeps looks across downgrade versions', () => {
    const migrated = migrateLightingControlProfile({
      version: 99,
      enabled: true,
      armed: false,
      endpoints: [
        {
          endpointId: 'e1',
          protocol: 'artnet',
          universe: 0,
          host: '127.0.0.1',
          port: 6454,
          priority: 100,
          interfaceId: null,
          label: 'A'
        }
      ],
      looks: [
        {
          lookId: 'l1',
          title: 'Red',
          patches: [{ endpointId: 'e1', channels: { '1': 200 }, fadeMs: 0 }]
        }
      ]
    })
    expect(migrated.looks).toHaveLength(1)
    expect(migrated.endpoints).toHaveLength(1)
  })

  it('clamps migrated maxHz to ≤40', () => {
    const migrated = migrateLightingControlProfile({
      version: 1,
      enabled: true,
      armed: false,
      maxHz: 60,
      endpoints: [],
      looks: []
    })
    expect(migrated.maxHz).toBe(40)
  })

  it('registers integration.lighting', () => {
    expect(
      buildCapabilityCatalogue().capabilities.some((c) => c.key === LIGHTING_INTEGRATION_CAPABILITY)
    ).toBe(true)
  })
})
