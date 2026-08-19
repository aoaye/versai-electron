import { AudioCaptureGateway } from '../../../src/main/audio/audioCaptureGateway'

function tone(length: number, fill = 1): Int16Array {
  return Int16Array.from({ length }, () => fill)
}

describe('AudioCaptureGateway', () => {
  it('discards audio while the consumer is running so length stays empty', () => {
    const gateway = new AudioCaptureGateway(16)
    gateway.pushFrame(tone(8, 1))
    expect(gateway.getStats().queueLength).toBe(0)
    expect(gateway.getStats().droppedFrames).toBe(0)
    expect(gateway.getStats().consumerPaused).toBe(false)
  })

  it('increases droppedFrames and stays bounded when the consumer is paused', () => {
    const gateway = new AudioCaptureGateway(16)
    gateway.setConsumerPaused(true)
    expect(gateway.getStats().consumerPaused).toBe(true)

    for (let i = 0; i < 8; i++) {
      gateway.pushFrame(tone(8, i + 1))
    }

    const stats = gateway.getStats()
    expect(stats.queueLength).toBe(16)
    expect(stats.queueLength).toBeLessThanOrEqual(stats.capacity)
    expect(stats.droppedFrames).toBeGreaterThan(0)
  })

  it('hands drained frames to an attached consumer after resume', () => {
    const gateway = new AudioCaptureGateway(32)
    const received: number[] = []
    gateway.setConsumerPaused(true)
    gateway.setConsumer((frame) => {
      received.push(...frame)
    })
    gateway.pushFrame(tone(4, 7))
    expect(gateway.getStats().queueLength).toBe(4)

    gateway.setConsumerPaused(false)
    expect(gateway.getStats().queueLength).toBe(0)
    expect(received).toEqual([])

    gateway.pushFrame(tone(4, 9))
    expect(received).toEqual([9, 9, 9, 9])
  })
})
