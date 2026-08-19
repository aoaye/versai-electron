import { AUDIO_QUEUE_CAPACITY_SAMPLES, AUDIO_SAMPLE_RATE } from '../../../src/shared/audioCapture'
import { DropOldestPcmQueue } from '../../../src/shared/dropOldestPcmQueue'

function tone(length: number, fill = 1): Int16Array {
  return Int16Array.from({ length }, () => fill)
}

describe('DropOldestPcmQueue', () => {
  it('stays within capacity and drops oldest samples under overflow', () => {
    const queue = new DropOldestPcmQueue(8)
    queue.push(tone(6, 1))
    queue.push(tone(6, 2))

    expect(queue.size).toBe(8)
    expect(queue.size).toBeLessThanOrEqual(queue.capacity)
    expect(queue.droppedFrames).toBe(1)
    expect(queue.stats.droppedSamples).toBe(4)

    const drained = queue.drain(8)
    expect(Array.from(drained.slice(0, 2))).toEqual([1, 1])
    expect(Array.from(drained.slice(2))).toEqual(Array(6).fill(2))
  })

  it('keeps the tail when a single frame exceeds capacity', () => {
    const queue = new DropOldestPcmQueue(4)
    queue.push(tone(2, 9))
    queue.push(tone(6, 3))
    expect(queue.size).toBe(4)
    expect(queue.droppedFrames).toBeGreaterThan(0)
    expect(Array.from(queue.drain(4))).toEqual([3, 3, 3, 3])
  })

  it('does not grow past the live 2s bound', () => {
    const queue = new DropOldestPcmQueue()
    expect(queue.capacity).toBe(AUDIO_QUEUE_CAPACITY_SAMPLES)
    const frame = tone(AUDIO_SAMPLE_RATE / 10, 5)
    for (let i = 0; i < 40; i++) {
      queue.push(frame)
    }
    expect(queue.size).toBeLessThanOrEqual(AUDIO_QUEUE_CAPACITY_SAMPLES)
    expect(queue.droppedFrames).toBeGreaterThan(0)
  })
})
