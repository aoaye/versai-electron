import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'

function attach(video: HTMLVideoElement, stream: MediaStream | null): void {
  video.srcObject = stream
}

interface CameraPreview {
  sources: { id: string; label: string }[]
  selected: string
  select: (id: string) => void
  status: 'idle' | 'requesting' | 'starting' | 'ready'
  error: string
  start: () => Promise<void>
  stop: () => void
}

export function useCameraPreview(
  video: RefObject<HTMLVideoElement | null>,
  clearCamera: () => void,
  visible: boolean
): CameraPreview {
  const [sources, list] = useState<CameraPreview['sources']>([])
  const [selected, choose] = useState('')
  const [error, warn] = useState('')
  const [status, setStatus] = useState<CameraPreview['status']>('idle')
  const generation = useRef(0)
  const enumeration = useRef(0)
  const capture = useRef<MediaStream | null>(null)
  const release = useCallback(() => {
    generation.current++
    const stream = capture.current
    capture.current = null
    if (stream) {
      for (const track of stream.getTracks()) {
        track.onended = null
        track.onmute = null
        track.stop()
      }
      if (video.current?.srcObject === stream) attach(video.current, null)
    }
  }, [video])
  const stop = useCallback(() => {
    clearCamera()
    release()
    setStatus('idle')
  }, [release, clearCamera])
  useLayoutEffect(
    () => () => {
      enumeration.current++
      release()
    },
    [release]
  )
  const refresh = useCallback(async () => {
    const version = ++enumeration.current
    try {
      const devices = await navigator.mediaDevices.enumerateDevices()
      if (version !== enumeration.current) return
      const cameras = devices
        .filter((d) => d.kind === 'videoinput' && d.deviceId)
        .map((d, i) => ({ id: d.deviceId, label: d.label || 'Camera ' + (i + 1) }))
      const track = capture.current?.getVideoTracks()[0]
      const actual = track?.getSettings().deviceId
      if (
        track &&
        (track.readyState === 'ended' ||
          (actual && cameras.length > 0 && !cameras.some((c) => c.id === actual)))
      ) {
        stop()
        warn('Camera disconnected. Select a camera and preview again.')
      }
      list(cameras)
    } catch {
      if (version === enumeration.current) list([])
    }
  }, [stop])
  useEffect(() => {
    if (!visible && status === 'idle') return
    const devices = navigator.mediaDevices
    const timer = setTimeout(() => void refresh(), 0)
    devices?.addEventListener?.('devicechange', refresh)
    return () => {
      devices?.removeEventListener?.('devicechange', refresh)
      clearTimeout(timer)
    }
  }, [refresh, visible, status])
  useEffect(() => {
    if (status !== 'starting') return
    const el = video.current
    const version = generation.current
    const check = (): void => {
      if (
        generation.current === version &&
        el?.srcObject === capture.current &&
        el &&
        el.readyState >= 2 &&
        el.videoWidth > 0
      )
        setStatus('ready')
    }
    const timeout = setTimeout(() => {
      if (generation.current !== version) return
      stop()
      warn('No picture received. Check the camera and preview again.')
    }, 8000)
    el?.addEventListener('loadeddata', check)
    el?.addEventListener('playing', check)
    const initial = setTimeout(check, 0)
    return () => {
      clearTimeout(initial)
      clearTimeout(timeout)
      el?.removeEventListener('loadeddata', check)
      el?.removeEventListener('playing', check)
    }
  }, [status, video, stop])
  async function start(): Promise<void> {
    stop()
    const version = generation.current
    warn('')
    setStatus('requesting')
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          ...(selected ? { deviceId: { exact: selected } } : {}),
          width: { ideal: 640 },
          height: { ideal: 360 }
        },
        audio: false
      })
      if (version !== generation.current || !video.current) {
        stream.getTracks().forEach((track) => track.stop())
        return
      }
      capture.current = stream
      const track = stream.getVideoTracks()[0]
      const actual = track?.getSettings().deviceId
      if (
        !track ||
        track.readyState === 'ended' ||
        (selected && actual !== selected) ||
        stream.getAudioTracks().length
      ) {
        stop()
        warn('Selected camera unavailable. Choose a camera and preview again.')
        return
      }
      if (actual) choose(actual)
      track.onended = () => {
        if (version !== generation.current) return
        stop()
        warn('Camera disconnected. Select a camera and preview again.')
        void refresh()
      }
      track.onmute = () => {
        if (version !== generation.current) return
        stop()
        warn('Camera signal lost. Check the source and preview again.')
      }
      attach(video.current, stream)
      setStatus('starting')
    } catch (error) {
      if (version !== generation.current) return
      stop()
      warn(
        error instanceof Error && error.name === 'NotAllowedError'
          ? 'Preview denied. Allow camera access in system settings and try again.'
          : 'Camera unavailable. Check the connection and close other apps using it.'
      )
    }
  }
  function select(id: string): void {
    stop()
    choose(id)
    warn('')
  }
  return { sources, selected, status, error, start, stop, select }
}
