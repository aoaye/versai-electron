/**
 * Art-Net ArtDmx and sACN E1.31 Data packet builders (VRS-235).
 * Pure functions — no I/O.
 */

/** Art-Net ArtDmx (OpCode 0x5000), UDP typically 6454. */
export function buildArtNetDmxPacket(input: {
  universe: number
  sequence: number
  physical: number
  dmx: Uint8Array
}): Uint8Array {
  const length = Math.min(512, Math.max(0, input.dmx.length))
  const packet = new Uint8Array(18 + length)
  // "Art-Net\0"
  packet.set([0x41, 0x72, 0x74, 0x2d, 0x4e, 0x65, 0x74, 0x00], 0)
  packet[8] = 0x00
  packet[9] = 0x50 // OpCode little-endian 0x5000
  packet[10] = 0x00 // ProtVer Hi
  packet[11] = 0x0e // ProtVer Lo 14
  packet[12] = input.sequence & 0xff
  packet[13] = input.physical & 0xff
  packet[14] = input.universe & 0xff
  packet[15] = (input.universe >> 8) & 0xff
  packet[16] = (length >> 8) & 0xff
  packet[17] = length & 0xff
  packet.set(input.dmx.subarray(0, length), 18)
  return packet
}

const SACN_ROOT_VECTOR = 0x00000004
const SACN_FRAME_VECTOR = 0x00000002
const SACN_DMP_VECTOR = 0x02

function writeU16(buf: Uint8Array, offset: number, value: number): void {
  buf[offset] = (value >> 8) & 0xff
  buf[offset + 1] = value & 0xff
}

function writeU32(buf: Uint8Array, offset: number, value: number): void {
  buf[offset] = (value >>> 24) & 0xff
  buf[offset + 1] = (value >>> 16) & 0xff
  buf[offset + 2] = (value >>> 8) & 0xff
  buf[offset + 3] = value & 0xff
}

/**
 * Minimal E1.31 Data packet (universe data). UDP typically 5568.
 * CID is 16 bytes; source name padded to 64.
 */
export function buildSacnDataPacket(input: {
  universe: number
  sequence: number
  priority: number
  cid: Uint8Array
  sourceName: string
  dmx: Uint8Array
}): Uint8Array {
  const propertyValues = new Uint8Array(1 + 512)
  propertyValues[0] = 0 // start code
  propertyValues.set(input.dmx.subarray(0, 512), 1)

  const dmpPduLength = 10 + propertyValues.length
  const framingPduLength = 77 + dmpPduLength
  const rootPduLength = 22 + framingPduLength
  const packet = new Uint8Array(16 + rootPduLength)

  // Root layer preamble
  writeU16(packet, 0, 0x0010)
  writeU16(packet, 2, 0x0000)
  packet.set([0x41, 0x53, 0x43, 0x2d, 0x45, 0x31, 0x2e, 0x31, 0x37, 0x00, 0x00, 0x00], 4)
  writeU16(packet, 16, 0x7000 | (rootPduLength & 0x0fff))
  writeU32(packet, 18, SACN_ROOT_VECTOR)
  const cid = input.cid.length >= 16 ? input.cid.subarray(0, 16) : new Uint8Array(16)
  packet.set(cid, 22)

  // Framing layer
  const framingOffset = 38
  writeU16(packet, framingOffset, 0x7000 | (framingPduLength & 0x0fff))
  writeU32(packet, framingOffset + 2, SACN_FRAME_VECTOR)
  const nameBytes = new TextEncoder().encode(input.sourceName.slice(0, 63))
  packet.set(nameBytes, framingOffset + 6)
  packet[framingOffset + 70] = Math.max(0, Math.min(200, input.priority)) & 0xff
  packet[framingOffset + 71] = 0 // sync hi
  packet[framingOffset + 72] = 0
  packet[framingOffset + 73] = input.sequence & 0xff
  packet[framingOffset + 74] = 0 // options
  writeU16(packet, framingOffset + 75, input.universe)

  // DMP layer
  const dmpOffset = framingOffset + 77
  writeU16(packet, dmpOffset, 0x7000 | (dmpPduLength & 0x0fff))
  packet[dmpOffset + 2] = SACN_DMP_VECTOR
  packet[dmpOffset + 3] = 0xa1
  writeU16(packet, dmpOffset + 4, 0x0000)
  writeU16(packet, dmpOffset + 6, 0x0001)
  writeU16(packet, dmpOffset + 8, propertyValues.length)
  packet.set(propertyValues, dmpOffset + 10)

  return packet
}

export function sacnMulticastAddress(universe: number): string {
  const u = Math.max(1, Math.min(63999, universe))
  const hi = (u >> 8) & 0xff
  const lo = u & 0xff
  return `239.255.${hi}.${lo}`
}

export const ARTNET_DEFAULT_PORT = 6454
export const SACN_DEFAULT_PORT = 5568
