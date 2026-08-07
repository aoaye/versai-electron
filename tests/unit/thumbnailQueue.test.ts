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

  it('drops oldest pending when maxQueueDepth is exceeded', () => {
    const queue = createThumbnailQueue({
      concurrency: 1,
      maxQueueDepth: 2,
      process: () => new Promise(() => {})
    })

    // First id starts immediately (in-flight); queue holds the rest.
    queue.enqueue('a')
    queue.enqueue('b')
    queue.enqueue('c')
    queue.enqueue('d') // should drop oldest waiting ('b')

    expect(queue.activeCount()).toBe(1)
    expect(queue.queuedSize()).toBe(2)
    expect(queue.pendingSize()).toBe(3) // a in-flight + 2 waiting
  })

  it('cancel removes a waiting id but not in-flight', async () => {
    let resolveA!: () => void
    const queue = createThumbnailQueue({
      concurrency: 1,
      process: (id) => {
        if (id === 'a') {
          return new Promise<void>((resolve) => {
            resolveA = resolve
          })
        }
        return Promise.resolve()
      }
    })

    queue.enqueue('a')
    queue.enqueue('b')
    queue.cancel('b')
    expect(queue.queuedSize()).toBe(0)
    expect(queue.pendingSize()).toBe(1) // a still in-flight

    queue.cancel('a') // in-flight — no-op for seen until finish
    expect(queue.pendingSize()).toBe(1)

    resolveA()
    await new Promise((r) => setTimeout(r, 10))
    expect(queue.pendingSize()).toBe(0)
  })

  it('clear empties the waiting queue', () => {
    const queue = createThumbnailQueue({
      concurrency: 1,
      process: () => new Promise(() => {})
    })
    queue.enqueue('a')
    queue.enqueue('b')
    queue.enqueue('c')
    queue.clear()
    expect(queue.queuedSize()).toBe(0)
    expect(queue.activeCount()).toBe(1)
    expect(queue.pendingSize()).toBe(1)
  })
})
