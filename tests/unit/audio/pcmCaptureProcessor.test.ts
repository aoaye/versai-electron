import { readFileSync } from 'node:fs'
import { join } from 'node:path'

interface WorkletMessage {
  rms: number
  samples: Float32Array
  channelCount: number
  endFrame: number
}

function loadProcessorClass(): new () => {
  port: { onmessage: ((ev: { data: unknown }) => void) | null; postMessage: jest.Mock }
  process: (inputs: Float32Array[][]) => boolean
} {
  let registered: unknown = null
  const g = globalThis as Record<string, unknown>
  const prevBase = g.AudioWorkletProcessor
  const prevReg = g.registerProcessor
  g.AudioWorkletProcessor = class {
    port = { onmessage: null, postMessage: jest.fn() }
  }
  g.registerProcessor = (_name: string, ctor: unknown) => {
    registered = ctor
  }
  try {
    const code = readFileSync(
      join(process.cwd(), 'src', 'renderer', 'src', 'audio', 'pcmCaptureProcessor.js'),
      'utf8'
    )
    new Function('currentFrame', code)(128)
    return registered as ReturnType<typeof loadProcessorClass>
  } finally {
    g.AudioWorkletProcessor = prevBase
    g.registerProcessor = prevReg
  }
}

describe('PcmCaptureProcessor channelMode (AI-05)', () => {
  it('mixes channels in mono-mix mode and isolates Left or Right without cross-bleed', () => {
    const Processor = loadProcessorClass()
    const proc = new Processor()
    const left = new Float32Array([0.8, 0.8, 0.8, 0.8])
    const right = new Float32Array([0.2, 0.2, 0.2, 0.2])

    proc.process([[left, right]])
    let msg = proc.port.postMessage.mock.calls[0]?.[0] as WorkletMessage
    expect(msg.samples[0]).toBeCloseTo(0.5, 5)
    expect(msg.endFrame).toBe(132)

    proc.port.postMessage.mockClear()
    proc.port.onmessage?.({ data: { channelMode: 'left-only' } })
    proc.process([[left, right]])
    msg = proc.port.postMessage.mock.calls[0]?.[0] as WorkletMessage
    expect(msg.samples[0]).toBeCloseTo(0.8, 5)

    proc.port.postMessage.mockClear()
    proc.port.onmessage?.({ data: { channelMode: 'right-only' } })
    proc.process([[left, right]])
    msg = proc.port.postMessage.mock.calls[0]?.[0] as WorkletMessage
    expect(msg.samples[0]).toBeCloseTo(0.2, 5)
  })

  it('falls back to channel 0 when right-only is active on mono hardware', () => {
    const Processor = loadProcessorClass()
    const proc = new Processor()
    const mono = new Float32Array([0.4, 0.4, 0.4, 0.4])

    proc.port.onmessage?.({ data: { channelMode: 'right-only' } })
    proc.process([[mono]])
    const msg = proc.port.postMessage.mock.calls[0]?.[0] as WorkletMessage
    expect(msg.samples[0]).toBeCloseTo(0.4, 5)
  })
})
