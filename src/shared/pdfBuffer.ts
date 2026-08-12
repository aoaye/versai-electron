/**
 * Normalize IPC / Buffer / TypedArray payloads into a clean Uint8Array for pdf.js.
 * Avoids the classic bug of wrapping `raw.buffer` without byteOffset/byteLength.
 */
export function toPdfUint8Array(raw: unknown): Uint8Array {
  if (raw instanceof Uint8Array) {
    return new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength)
  }

  if (ArrayBuffer.isView(raw)) {
    const view = raw as ArrayBufferView
    return new Uint8Array(view.buffer, view.byteOffset, view.byteLength)
  }

  if (raw instanceof ArrayBuffer) {
    return new Uint8Array(raw)
  }

  if (raw && typeof raw === 'object') {
    const obj = raw as { type?: string; data?: unknown }
    if (obj.type === 'Buffer' && Array.isArray(obj.data)) {
      return Uint8Array.from(obj.data as number[])
    }
    if (Array.isArray(obj.data)) {
      return Uint8Array.from(obj.data as number[])
    }
  }

  if (Array.isArray(raw)) {
    return Uint8Array.from(raw as number[])
  }

  throw new Error('Invalid PDF file buffer received from disk read')
}
