import { randomUUID } from 'node:crypto'
import { unwrapUtilityMessage } from '../ml/utilityEntryPort'
import type { SecondPassRequest, SecondPassResponse } from './utilityProtocol'
import type { SecondPassFinalizer } from './whisperSecondPassFinalizer'

export interface SecondPassPortLike {
  postMessage: (msg: SecondPassRequest) => void
  on?: (event: string, listener: (e: unknown) => void) => void
  start?: () => void
  close?: () => void
}

export class RemoteSecondPassFinalizer implements SecondPassFinalizer {
  private available = false
  private disposed = false
  private activeInitId?: string
  private readyResolve?: (available: boolean) => void
  private readonly pending = new Map<string, (text: string) => void>()

  constructor(private readonly port: SecondPassPortLike) {
    this.port.on?.('message', (event) => {
      const msg = unwrapUtilityMessage<SecondPassResponse | undefined>(event)
      if (!msg || typeof msg !== 'object') return
      if (msg.type === 'ready') {
        const res = this.readyResolve
        if (!res) return
        if (this.activeInitId !== undefined && msg.initId !== this.activeInitId) return
        this.activeInitId = undefined
        this.readyResolve = undefined
        this.available = msg.available && !this.disposed
        res(this.available)
        return
      }
      if (msg.type === 'result') {
        const resolve = this.pending.get(msg.id)
        if (resolve) {
          this.pending.delete(msg.id)
          resolve(typeof msg.text === 'string' ? msg.text : '')
        }
      }
    })
    this.port.on?.('close', () => {
      this.failAll()
    })
    this.port.start?.()
  }

  async init(modelDir: string, numThreads: number): Promise<boolean> {
    if (this.disposed) return false
    this.available = false
    this.activeInitId = undefined
    const priorReady = this.readyResolve
    this.readyResolve = undefined
    priorReady?.(false)
    const initId = randomUUID()
    return new Promise<boolean>((resolve) => {
      const finish = (ok: boolean): void => {
        clearTimeout(timer)
        resolve(ok)
      }
      const timer = setTimeout(() => {
        if (this.readyResolve === finish) {
          this.activeInitId = undefined
          this.readyResolve = undefined
          this.available = false
          resolve(false)
        }
      }, 30_000)
      timer.unref?.()
      this.activeInitId = initId
      this.readyResolve = finish
      try {
        this.port.postMessage({ type: 'init', initId, modelDir, numThreads })
      } catch {
        clearTimeout(timer)
        this.activeInitId = undefined
        this.readyResolve = undefined
        this.available = false
        resolve(false)
      }
    })
  }

  isAvailable(): boolean {
    return this.available && !this.disposed
  }

  isPending(): boolean {
    return this.readyResolve !== undefined && !this.disposed
  }

  async transcribe(
    samples: Float32Array,
    sampleRate: number,
    signal?: AbortSignal
  ): Promise<string> {
    if (!this.isAvailable() || signal?.aborted || samples.length === 0) return ''
    const id = randomUUID()
    return new Promise<string>((resolve) => {
      const onAbort = (): void => {
        if (!this.pending.delete(id)) return
        try {
          this.port.postMessage({ type: 'abort', id })
        } catch {
          // Port may already be closed
        }
        resolve('')
      }
      const finish = (text: string): void => {
        signal?.removeEventListener('abort', onAbort)
        resolve(text)
      }
      this.pending.set(id, finish)
      signal?.addEventListener('abort', onAbort, { once: true })
      try {
        const buffer = samples.slice().buffer
        this.port.postMessage({ type: 'transcribe', id, sampleRate, samples: buffer })
      } catch {
        this.pending.delete(id)
        signal?.removeEventListener('abort', onAbort)
        resolve('')
      }
    })
  }

  private failAll(): void {
    this.available = false
    this.activeInitId = undefined
    const ready = this.readyResolve
    this.readyResolve = undefined
    ready?.(false)
    for (const resolve of this.pending.values()) resolve('')
    this.pending.clear()
  }

  resetDecoder(): void {
    if (this.disposed) return
    this.failAll()
    try {
      this.port.postMessage({ type: 'stop' })
    } catch {
      // Ignore if port already closed
    }
  }

  dispose(): void {
    if (this.disposed) return
    this.resetDecoder()
    this.disposed = true
    this.port.close?.()
  }
}
