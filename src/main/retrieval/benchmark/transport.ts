import { gzipSync, gunzipSync } from 'node:zlib'
import type { TransportMetrics } from '../../../shared/retrieval/types'

export function measureGzipTransport(raw: Uint8Array): TransportMetrics {
  const compressed = gzipSync(raw, { level: 9 })
  const decodeStarted = process.hrtime.bigint()
  const decoded = gunzipSync(compressed)
  const decodeMs = Number(process.hrtime.bigint() - decodeStarted) / 1e6

  return {
    rawBytes: raw.byteLength,
    compressedBytes: compressed.byteLength,
    ratio: compressed.byteLength === 0 ? 0 : raw.byteLength / compressed.byteLength,
    decodeMs,
    peakTemporaryBytes: raw.byteLength + compressed.byteLength + decoded.byteLength,
    encoding: 'gzip'
  }
}

export function shouldAdoptTransport(metrics: TransportMetrics): boolean {
  return metrics.ratio >= 1.4 && metrics.decodeMs < 200
}
