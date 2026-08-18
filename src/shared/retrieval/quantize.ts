const INT8_SCALE = 127

export function l2Normalize(vector: Float32Array): Float32Array {
  let sumSquares = 0
  for (let i = 0; i < vector.length; i += 1) {
    const value = vector[i] ?? 0
    sumSquares += value * value
  }
  const norm = Math.sqrt(sumSquares)
  const out = new Float32Array(vector.length)
  if (norm === 0) {
    return out
  }
  for (let i = 0; i < vector.length; i += 1) {
    out[i] = (vector[i] ?? 0) / norm
  }
  return out
}

export function truncateMrl(vector: Float32Array, dimension: number): Float32Array {
  if (dimension <= 0) {
    throw new Error(`MRL dimension must be positive, received ${dimension}`)
  }
  if (dimension > vector.length) {
    throw new Error(`Cannot truncate ${vector.length}-d vector to ${dimension}`)
  }
  return l2Normalize(vector.subarray(0, dimension))
}

export function quantizeInt8(vector: Float32Array): Int8Array {
  const out = new Int8Array(vector.length)
  for (let i = 0; i < vector.length; i += 1) {
    const scaled = Math.round((vector[i] ?? 0) * INT8_SCALE)
    out[i] = Math.max(-INT8_SCALE, Math.min(INT8_SCALE, scaled))
  }
  return out
}

export function dequantizeInt8(vector: Int8Array): Float32Array {
  const out = new Float32Array(vector.length)
  for (let i = 0; i < vector.length; i += 1) {
    out[i] = (vector[i] ?? 0) / INT8_SCALE
  }
  return l2Normalize(out)
}

export const INT8_QUANT_SCALE = INT8_SCALE
