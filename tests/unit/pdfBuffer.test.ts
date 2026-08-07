import { toPdfUint8Array } from '../../src/shared/pdfBuffer'

describe('toPdfUint8Array', () => {
  it('copies Uint8Array with correct byteOffset/byteLength', () => {
    const backing = new Uint8Array([0, 1, 2, 3, 4, 5])
    const sliced = backing.subarray(2, 5)
    const result = toPdfUint8Array(sliced)
    expect(Array.from(result)).toEqual([2, 3, 4])
  })

  it('handles Node-style Buffer JSON payloads', () => {
    const result = toPdfUint8Array({ type: 'Buffer', data: [10, 20, 30] })
    expect(Array.from(result)).toEqual([10, 20, 30])
  })

  it('handles plain number arrays', () => {
    const result = toPdfUint8Array([7, 8, 9])
    expect(Array.from(result)).toEqual([7, 8, 9])
  })

  it('throws on invalid input', () => {
    expect(() => toPdfUint8Array('not-a-buffer')).toThrow(/Invalid PDF file buffer/)
  })
})
