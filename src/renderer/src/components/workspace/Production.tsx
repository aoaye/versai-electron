import { useEffect, useState, useRef } from 'react'
import { Button, Input, Switch } from '../ui'
import { useOutputStore } from '../../stores/outputStore'
import type { Destination, Layers } from '../../../../shared/production'

export function Production({ close }: { close: () => void }): React.JSX.Element {
  const [target, choose] = useState<Destination>('Audience')
  const [left, move] = useState(false)
  const [small, minimise] = useState(false)
  const video = useRef<HTMLVideoElement>(null)
  const [stream, setStream] = useState<MediaStream>()
  const [error, warn] = useState('')
  const [sending, send] = useState(false)
  const [busy, wait] = useState(false)
  const [inset, pip] = useState(true)
  const [text, write] = useState('')
  const [seconds, duration] = useState(15)
  const [notice, announce] = useState('')
  const valid = useOutputStore((s) => !s.isFrozen && s.outputMode === 'live')
  const active = !!notice || sending
  if (!valid && active) {
    announce('')
    send(false)
  }
  useEffect(() => {
    if (!notice) return
    const timer = setTimeout(() => announce(''), seconds * 1000)
    return () => clearTimeout(timer)
  }, [notice, seconds])
  useEffect(() => {
    if (!stream) return
    const el = video.current!
    el.srcObject = stream
    const ended = (): void => {
      send(false)
      setStream(undefined)
      warn('Camera disconnected.')
    }
    stream.getVideoTracks().forEach((t) => (t.onended = ended))
    return () => {
      stream.getTracks().forEach((t) => t.stop())
      el.srcObject = null
    }
  }, [stream])
  async function start(): Promise<void> {
    wait(true)
    warn('')
    try {
      const camera = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 640 }, height: { ideal: 360 } },
        audio: false
      })
      if (video.current) setStream(camera)
      else camera.getTracks().forEach((t) => t.stop())
    } catch {
      warn('Camera unavailable. Check your camera and permissions.')
    } finally {
      wait(false)
    }
  }
  useEffect(() => {
    if (!active) return
    return () => {
      void window.api.production?.send(target, {}).catch(() => {})
    }
  }, [active, target])
  useEffect(() => {
    const api = window.api.production
    if (!api || !active || !valid) return
    const canvas = document.createElement('canvas')
    let closed = false
    let pending = false
    async function publish(): Promise<void> {
      if (pending || closed) return
      pending = true
      try {
        const frame: Layers = {}
        if (notice) frame.notice = notice
        const el = video.current
        if (sending && el && el.readyState >= 2 && el.videoWidth) {
          canvas.width = Math.min(640, el.videoWidth)
          canvas.height = Math.round((canvas.width * el.videoHeight) / el.videoWidth)
          canvas.getContext('2d')!.drawImage(el, 0, 0, canvas.width, canvas.height)
          frame.image = canvas.toDataURL('image/jpeg', 0.68)
          frame.inset = inset
        }
        if (!(await api!.send(target, frame))) throw new Error()
      } catch {
        if (!closed) {
          warn('Cannot send. Check that the selected output is open.')
          send(false)
          announce('')
        }
      } finally {
        pending = false
      }
    }
    void publish()
    const timer = setInterval(() => void publish(), sending ? 100 : 500)
    return () => {
      closed = true
      clearInterval(timer)
    }
  }, [active, valid, target, notice, sending, inset])
  return (
    <aside
      aria-label="Camera and notices"
      className={
        'fixed top-16 z-50 max-h-[80vh] overflow-y-auto w-80 max-w-full bg-background border border-border-subtle rounded-lg shadow-lg p-md space-y-sm ' +
        (left ? 'left-2' : 'right-2')
      }
      onKeyDown={(e) => e.stopPropagation()}
    >
      <div className="flex flex-wrap gap-xs items-center">
        <strong>
          {active ? 'Sending to ' + target : stream ? 'Private preview' : 'Camera and notices'}
        </strong>
        <Button size="sm" variant="ghost" onClick={() => move(!left)}>
          Move
        </Button>
        <Button size="sm" variant="ghost" onClick={() => minimise(!small)}>
          {small ? 'Expand' : 'Minimise'}
        </Button>
        <Button size="sm" variant="ghost" onClick={close}>
          Stop & close
        </Button>
      </div>
      {error && <p role="alert">{error}</p>}
      {!valid && <p>Return to live mode and unfreeze before sending.</p>}
      <div className={small ? 'hidden' : 'space-y-sm'}>
        <div className="flex gap-xs">
          {(['Audience', 'Stream'] as const).map((t) => (
            <Button
              key={t}
              aria-pressed={target === t}
              disabled={active}
              variant={target === t ? 'primary' : 'ghost'}
              onClick={() => choose(t)}
            >
              {t}
            </Button>
          ))}
        </div>
        <video
          className={stream ? 'w-full max-h-40 bg-black' : 'hidden'}
          ref={video}
          autoPlay
          muted
          playsInline
        />
        {stream ? (
          <>
            <Switch checked={inset} disabled={sending} onCheckedChange={pip} /> Picture in picture
            <div className="flex flex-wrap gap-xs">
              <Button
                disabled={!valid || sending}
                onClick={() => {
                  warn('')
                  send(true)
                }}
              >
                Send camera
              </Button>
              <Button
                variant="ghost"
                onClick={() => {
                  send(false)
                  setStream(undefined)
                }}
              >
                Stop preview
              </Button>
            </div>
          </>
        ) : (
          <Button disabled={busy} onClick={() => void start()}>
            Preview camera
          </Button>
        )}
        <label>
          Public notice
          <Input value={text} maxLength={120} onChange={(e) => write(e.target.value)} />
        </label>
        <label>
          Seconds (1–300)
          <Input
            type="number"
            disabled={!!notice}
            value={seconds || ''}
            onChange={(e) => duration(Number(e.target.value))}
          />
        </label>
        <Button
          disabled={!valid || !text.trim() || !!notice || seconds < 1 || seconds > 300}
          onClick={() => {
            warn('')
            announce(text.trim())
          }}
        >
          Send notice
        </Button>
      </div>
      {sending && <Button onClick={() => send(false)}>Clear camera</Button>}
      {notice && <Button onClick={() => announce('')}>Clear notice</Button>}
    </aside>
  )
}
