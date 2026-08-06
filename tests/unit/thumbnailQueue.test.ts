import { createThumbnailQueue } from '../../src/renderer/src/utils/thumbnailQueue'

describe('createThumbnailQueue', () => {
  it('respects concurrency of 2', async () => {
    let maxActive = 0
    let active = 0

    const queue = createThumbnailQueue({
      concurrency: 2,
      process: async () => {
        active++
        maxActive = Math.max(maxActive, active)
        await new Promise((r) => setTimeout(r, 20))
        active--
      }
    })

    queue.enqueue('1')
    queue.enqueue('2')
    queue.enqueue('3')
    queue.enqueue('4')

    await new Promise((r) => setTimeout(r, 5))
    expect(maxActive).toBeLessThanOrEqual(2)
    expect(queue.activeCount()).toBeLessThanOrEqual(2)

    await new Promise((r) => setTimeout(r, 100))
    expect(queue.activeCount()).toBe(0)
    expect(maxActive).toBe(2)
  })

  it('dedupes the same id while pending', async () => {
    const calls: string[] = []
    const queue = createThumbnailQueue({
      concurrency: 1,
      process: async (id) => {
        calls.push(id)
        await new Promise((r) => setTimeout(r, 15))
      }
    })

    queue.enqueue('x')
    queue.enqueue('x')
    queue.enqueue('x')
    await new Promise((r) => setTimeout(r, 50))
    expect(calls).toEqual(['x'])
  })

  it('pendingSize tracks queued and in-flight ids', () => {
    const queue = createThumbnailQueue({
      concurrency: 1,
      process: () => new Promise(() => {})
    })
    queue.enqueue('a')
    queue.enqueue('b')
    expect(queue.pendingSize()).toBe(2)
    expect(queue.activeCount()).toBe(1)
  })
})
