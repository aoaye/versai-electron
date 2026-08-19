import { INT8_QUANT_SCALE } from '../../shared/retrieval/quantize'
import {
  VECTOR_ARTIFACT_FORMAT_VERSION,
  type IndexKey,
  type Quantization
} from '../../shared/retrieval/types'

export const VECTOR_ARTIFACT_MAGIC = Buffer.from('VRSI')
export const VECTOR_ARTIFACT_HEADER_BYTES = 64
export const VECTOR_DTYPE_INT8 = 1

export interface VectorArtifactHeader {
  formatVersion: number
  dtype: number
  dimension: number
  rowCount: number
  quantScale: number
}

export function expectedMatrixBytes(rowCount: number, dimension: number): number {
  return rowCount * dimension
}

export function expectedArtifactBytes(rowCount: number, dimension: number): number {
  return VECTOR_ARTIFACT_HEADER_BYTES + expectedMatrixBytes(rowCount, dimension)
}

export function encodeVectorArtifactHeader(header: VectorArtifactHeader): Buffer {
  if (header.formatVersion !== VECTOR_ARTIFACT_FORMAT_VERSION) {
    throw new Error(`Unsupported format version ${header.formatVersion}`)
  }
  if (header.dtype !== VECTOR_DTYPE_INT8) {
    throw new Error(`Unsupported dtype ${header.dtype}; VRS-128 ships int8 only`)
  }
  const buffer = Buffer.alloc(VECTOR_ARTIFACT_HEADER_BYTES)
  VECTOR_ARTIFACT_MAGIC.copy(buffer, 0)
  buffer.writeUInt32LE(header.formatVersion, 4)
  buffer.writeUInt8(header.dtype, 8)
  buffer.writeUInt8(0, 9)
  buffer.writeUInt16LE(header.dimension, 10)
  buffer.writeUInt32LE(header.rowCount, 12)
  buffer.writeFloatLE(header.quantScale, 16)
  return buffer
}

export function decodeVectorArtifactHeader(buffer: Buffer): VectorArtifactHeader {
  if (buffer.byteLength < VECTOR_ARTIFACT_HEADER_BYTES) {
    throw new Error(
      `Artifact too short for header: ${buffer.byteLength} < ${VECTOR_ARTIFACT_HEADER_BYTES}`
    )
  }
  const magic = buffer.subarray(0, 4)
  if (!magic.equals(VECTOR_ARTIFACT_MAGIC)) {
    throw new Error(`Invalid artifact magic: expected VRSI`)
  }
  return {
    formatVersion: buffer.readUInt32LE(4),
    dtype: buffer.readUInt8(8),
    dimension: buffer.readUInt16LE(10),
    rowCount: buffer.readUInt32LE(12),
    quantScale: buffer.readFloatLE(16)
  }
}

export interface ValidatedVectorArtifact {
  header: VectorArtifactHeader
  matrix: Int8Array
  buffer: Buffer
}

export function validateVectorArtifactBuffer(
  buffer: Buffer,
  expected: {
    indexKey: IndexKey
    expectedSha256?: string
    sha256: string
  }
): ValidatedVectorArtifact {
  const header = decodeVectorArtifactHeader(buffer)

  if (header.formatVersion !== expected.indexKey.formatVersion) {
    throw new Error(
      `Format version mismatch: header ${header.formatVersion} vs key ${expected.indexKey.formatVersion}`
    )
  }
  if (header.formatVersion !== VECTOR_ARTIFACT_FORMAT_VERSION) {
    throw new Error(`Unsupported format version ${header.formatVersion}`)
  }
  if (header.dtype !== VECTOR_DTYPE_INT8) {
    throw new Error(`Unsupported dtype ${header.dtype}; expected int8`)
  }
  if (header.dimension !== expected.indexKey.dimension) {
    throw new Error(
      `Dimension mismatch: header ${header.dimension} vs key ${expected.indexKey.dimension}`
    )
  }
  if (expected.indexKey.quantization !== 'int8') {
    throw new Error(`IndexKey quantization must be int8, got ${expected.indexKey.quantization}`)
  }
  if (Math.abs(header.quantScale - INT8_QUANT_SCALE) > 1e-5) {
    throw new Error(`quantScale mismatch: header ${header.quantScale} vs ${INT8_QUANT_SCALE}`)
  }

  const expectedLen = expectedArtifactBytes(header.rowCount, header.dimension)
  if (buffer.byteLength !== expectedLen) {
    throw new Error(`Artifact length mismatch: expected ${expectedLen}, got ${buffer.byteLength}`)
  }

  if (
    expected.expectedSha256 &&
    expected.sha256.toLowerCase() !== expected.expectedSha256.toLowerCase()
  ) {
    throw new Error(
      `Artifact checksum mismatch: expected ${expected.expectedSha256}, got ${expected.sha256}`
    )
  }

  const matrix = new Int8Array(
    buffer.buffer,
    buffer.byteOffset + VECTOR_ARTIFACT_HEADER_BYTES,
    expectedMatrixBytes(header.rowCount, header.dimension)
  )

  return { header, matrix, buffer }
}

export function buildInt8ArtifactBytes(
  rows: readonly Int8Array[],
  dimension: number
): { bytes: Buffer; header: VectorArtifactHeader } {
  const rowCount = rows.length
  for (const row of rows) {
    if (row.length !== dimension) {
      throw new Error(`Row dimension ${row.length} != ${dimension}`)
    }
  }
  const header: VectorArtifactHeader = {
    formatVersion: VECTOR_ARTIFACT_FORMAT_VERSION,
    dtype: VECTOR_DTYPE_INT8,
    dimension,
    rowCount,
    quantScale: INT8_QUANT_SCALE
  }
  const bytes = Buffer.alloc(expectedArtifactBytes(rowCount, dimension))
  encodeVectorArtifactHeader(header).copy(bytes, 0)
  let offset = VECTOR_ARTIFACT_HEADER_BYTES
  for (const row of rows) {
    bytes.set(row, offset)
    offset += dimension
  }
  return { bytes, header }
}

export function quantizationFromDtype(dtype: number): Quantization {
  if (dtype === VECTOR_DTYPE_INT8) return 'int8'
  throw new Error(`Unknown dtype ${dtype}`)
}
