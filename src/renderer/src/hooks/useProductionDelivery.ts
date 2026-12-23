import { useCallback, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { useOutputStore } from '../stores/outputStore'
import {
  noticeDraftSchema,
  type Destination,
  type Layers,
  type NoticeDraft,
  type PublishedNotice
} from '../../../shared/production'

interface Run {
  session: Promise<string | null>
  queued?: () => void
  pending: boolean
}

const permitted = (state: ReturnType<typeof useOutputStore.getState>): boolean =>
  !state.isFrozen && state.outputMode === 'live'

interface Delivery {
  valid: boolean
  active: boolean
  accepted: boolean
  cameraPending: boolean
  sending: boolean
  notice: PublishedNotice | null
  startLayer: (layer: 'camera' | 'notice', draft?: NoticeDraft) => void
  clearCamera: () => void
  clearNotice: () => void
}
export function useProductionDelivery(
  target: Destination,
  video: RefObject<HTMLVideoElement | null>,
  inset: boolean,
  warn: (message: string) => void
): Delivery {
  const current = useRef<Run | null>(null)
  const [sending, send] = useState(false)
  const [notice, announce] = useState<PublishedNotice | null>(null)
  const [accepted, ack] = useState(false)
  const [cameraReady, ready] = useState(false)
  const valid = useOutputStore(permitted)
  const active = !!notice || sending

  const release = useCallback(() => {
    const run = current.current
    current.current = null
    if (run) useOutputStore.setState({ publicLayersActive: false })
    if (run)
      void run.session.then((id) => (id ? window.api.production?.end(id) : false)).catch(() => {})
  }, [])
  const stop = useCallback(() => {
    release()
    send(false)
    announce(null)
    ack(false)
  }, [release])

  useLayoutEffect(() => {
    const unsubscribe = useOutputStore.subscribe((state) => {
      if (!permitted(state) && current.current) stop()
    })
    return () => {
      unsubscribe()
      release()
    }
  }, [release, stop])

  useLayoutEffect(() => {
    if (!notice) return
    const timer = setTimeout(
      () => announce((value) => (value === notice ? null : value)),
      Math.max(0, notice.expiresAt - Date.now())
    )
    return () => clearTimeout(timer)
  }, [notice])

  // Only a deliberate operator action may acquire a destination.
  function startLayer(layer: 'camera' | 'notice', draft?: NoticeDraft): void {
    const parsed = layer === 'notice' ? noticeDraftSchema.safeParse(draft) : null
    if (parsed && !parsed.success) return
    const api = window.api.production
    if (!api || !permitted(useOutputStore.getState())) return
    if (!current.current)
      current.current = { session: api.begin(target).catch(() => null), pending: false }
    useOutputStore.setState({ publicLayersActive: true })
    warn('')
    if (!active) ack(false)
    if (layer === 'camera') {
      ready(false)
      send(true)
    } else if (parsed?.success) {
      ack(false)
      announce({ ...parsed.data, expiresAt: Date.now() + parsed.data.seconds * 1000 })
    }
  }

  useLayoutEffect(() => {
    const run = current.current
    if (!active || !valid) {
      release()
      return
    }
    if (!run) return
    const canvas = document.createElement('canvas')
    let closed = false
    const live = (): boolean => !closed && current.current === run
    const started = Date.now()
    async function publish(): Promise<void> {
      if (!run || !live()) return
      if (run.pending) {
        run.queued = () => void publish()
        return
      }
      run.pending = true
      try {
        const session = await run.session
        if (!live()) return
        if (!session) throw new Error()
        const frame: Layers = {}
        if (notice && notice.expiresAt > Date.now()) frame.notice = notice
        const el = video.current
        if (sending) {
          if (el && el.readyState >= 2 && el.videoWidth) {
            canvas.width = Math.min(640, el.videoWidth)
            canvas.height = Math.round((canvas.width * el.videoHeight) / el.videoWidth)
            canvas.getContext('2d')!.drawImage(el, 0, 0, canvas.width, canvas.height)
            frame.image = canvas.toDataURL('image/jpeg', 0.68)
            frame.inset = inset
          } else if (Date.now() - started > 4000) {
            send(false)
            warn('No camera frames. Check the preview and try again.')
            return
          }
        }
        if (!(await window.api.production?.send(session, frame))) throw new Error()
        if (live()) {
          ack(!!frame.notice || !!frame.image)
          ready(!!frame.image)
        }
      } catch {
        if (live()) {
          stop()
          warn('Send stopped. Check that ' + target + ' is open and ready, then send again.')
        }
      } finally {
        run.pending = false
        const next = run.queued
        run.queued = undefined
        next?.()
      }
    }
    void publish()
    const timer = setInterval(() => void publish(), sending ? 100 : 500)
    return () => {
      closed = true
      clearInterval(timer)
    }
  }, [active, valid, target, notice, sending, inset, video, release, stop, warn])

  return {
    valid,
    active,
    accepted,
    cameraPending: sending && !cameraReady,
    sending,
    notice,
    startLayer,
    clearCamera: useCallback(() => send(false), []),
    clearNotice: useCallback(() => announce(null), [])
  }
}
