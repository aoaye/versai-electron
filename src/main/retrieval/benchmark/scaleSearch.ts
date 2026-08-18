/**
 * Brute-force exact cosine at FULL_VERSE scale, independent of embedding quality.
 * Used to decide whether VRS-128 needs sqlite-vec.
 */
export function measureExactSearchScale(args: {
  rowCount: number
  dimension: number
  queries?: number
  quantization: 'float32' | 'int8'
}): { p50Ms: number; p95Ms: number; vectorBytes: number } {
  const { rowCount, dimension, quantization } = args
  const queryCount = args.queries ?? 50

  const rows =
    quantization === 'int8'
      ? new Int8Array(rowCount * dimension)
      : new Float32Array(rowCount * dimension)
  for (let i = 0; i < rows.length; i += 1) {
    rows[i] = quantization === 'int8' ? ((i * 17) % 254) - 127 : ((i * 17) % 1000) / 1000
  }
  const query =
    quantization === 'int8'
      ? Int8Array.from({ length: dimension }, (_, i) => (i % 127) - 63)
      : new Float32Array(dimension)
  if (query instanceof Float32Array) {
    for (let i = 0; i < dimension; i += 1) {
      query[i] = (i % 13) / 13
    }
  }

  const times: number[] = []
  for (let q = 0; q < queryCount; q += 1) {
    const started = process.hrtime.bigint()
    let best = -Infinity
    for (let row = 0; row < rowCount; row += 1) {
      const offset = row * dimension
      let dot = 0
      for (let d = 0; d < dimension; d += 1) {
        dot += Number(rows[offset + d] ?? 0) * Number(query[d] ?? 0)
      }
      if (dot > best) best = dot
    }
    times.push(Number(process.hrtime.bigint() - started) / 1e6)
    void best
  }

  times.sort((a, b) => a - b)
  const p50 = times[Math.floor((times.length - 1) * 0.5)] ?? 0
  const p95 = times[Math.floor((times.length - 1) * 0.95)] ?? 0
  const bytesPerValue = quantization === 'int8' ? 1 : 4
  return {
    p50Ms: p50,
    p95Ms: p95,
    vectorBytes: rowCount * dimension * bytesPerValue
  }
}
