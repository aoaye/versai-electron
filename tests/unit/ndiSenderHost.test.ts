import { EventEmitter } from 'node:events'
import { spawn } from 'node:child_process'
import { PassThrough } from 'node:stream'
import { NdiSenderHost } from '../../src/main/ndi/ndiSenderHost'

jest.mock('node:child_process', () => ({ spawn: jest.fn() }))

it('counts skipped frames only and ignores exit events from replaced senders', () => {
  const mockChild = (): EventEmitter & { stdin: EventEmitter & { write: jest.Mock } } =>
    Object.assign(new EventEmitter(), {
      stdin: Object.assign(new EventEmitter(), {
        write: jest.fn().mockReturnValue(true),
        writable: true,
        end: jest.fn()
      }),
      stdout: new PassThrough(),
      stderr: new PassThrough(),
      kill: jest.fn()
    })
  const a = mockChild()
  const b = mockChild()
  ;(spawn as jest.Mock).mockReturnValueOnce(a).mockReturnValueOnce(b)
  const onExit = jest.fn()
  const host = new NdiSenderHost({ onExit, onStatus: jest.fn(), onError: jest.fn() })
  host.start('sender', 'lib')
  a.stdin.write.mockReturnValueOnce(true).mockReturnValueOnce(false)
  const frame = Buffer.alloc(64)
  expect(host.sendVideo(frame)).toBe(true)
  expect(host.droppedDueToBackpressure).toBe(0)
  expect(host.sendVideo(frame)).toBe(false)
  expect(host.droppedDueToBackpressure).toBe(1)
  a.stdin.emit('drain')
  expect(host.sendVideo(frame)).toBe(true)
  host.start('sender', 'lib')
  a.emit('exit', 0)
  expect(onExit).not.toHaveBeenCalled()
  expect(host.sendVideo(frame)).toBe(true)
  host.stop()
})
