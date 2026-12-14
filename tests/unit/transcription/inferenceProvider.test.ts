import { createDevicePipeline, createSherpaModel } from '../../../src/main/ml/inferenceProvider'

describe('same-model provider fallback', () => {
  it('replays a failed operation once on CPU and stays there', () => {
    const build = jest.fn((device: string) => device)
    const session = createSherpaModel('test', build, 'dml')
    const result = session.run((device) => {
      if (device === 'directml') throw new Error('device lost')
      return 'transcript'
    })
    expect(result).toBe('transcript')
    expect(session.run((device) => device)).toBe('cpu')
    expect(build.mock.calls).toEqual([['directml'], ['cpu']])
    expect(() =>
      session.run(() => {
        throw new Error('cpu failure')
      })
    ).toThrow('cpu failure')
    expect(build).toHaveBeenCalledTimes(2)
  })

  it('replays a failed async operation once on CPU via runAsync and stays there', async () => {
    const build = jest.fn((device: string) => device)
    const session = createSherpaModel('test-async', build, 'dml')
    const result = await session.runAsync(async (device) => {
      if (device === 'directml') throw new Error('async device lost')
      return 'async transcript'
    })
    expect(result).toBe('async transcript')
    expect(await session.runAsync(async (device) => device)).toBe('cpu')
    expect(build.mock.calls).toEqual([['directml'], ['cpu']])
    await expect(
      session.runAsync(async () => {
        throw new Error('async cpu failure')
      })
    ).rejects.toThrow('async cpu failure')
    expect(build).toHaveBeenCalledTimes(2)
  })

  it('releases the GPU pipeline before replay and serializes overlapping requests', async () => {
    const events: string[] = []
    const session = await createDevicePipeline(
      'test',
      async (device) => {
        events.push('load ' + device)
        return {
          device,
          dispose: () => {
            events.push('dispose ' + device)
          }
        }
      },
      'cuda'
    )
    const first = session.run(async (model) => {
      if (model.device === 'cuda') throw new Error('device lost')
      events.push('first ' + model.device)
      return 1
    })
    const second = session.run(async (model) => {
      events.push('second ' + model.device)
      return 2
    })
    expect(await Promise.all([first, second])).toEqual([1, 2])
    await session.dispose()
    expect(events).toEqual([
      'load cuda',
      'dispose cuda',
      'load cpu',
      'first cpu',
      'second cpu',
      'dispose cpu'
    ])
  })
})
