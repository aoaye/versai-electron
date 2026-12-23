import { useEffect, useState, useRef } from 'react'
import { Button, Input, Switch } from '../ui'
import { useProductionDelivery } from '../../hooks/useProductionDelivery'
import type { Destination } from '../../../../shared/production'

export function Production({ close }: { close: () => void }): React.JSX.Element {
  const [target, choose] = useState<Destination>('Audience')
  const [left, move] = useState(false)
  const [small, minimise] = useState(false)
  const video = useRef<HTMLVideoElement>(null)
  const [stream, setStream] = useState<MediaStream>()
  const [error, warn] = useState('')
  const [busy, wait] = useState(false)
  const [inset, pip] = useState(true)
  const [text, write] = useState('')
  const [seconds, duration] = useState(15)
  const {
    valid,
    active,
    accepted,
    cameraPending,
    sending,
    notice,
    startLayer,
    clearCamera,
    clearNotice
  } = useProductionDelivery(target, video, inset, warn)
  useEffect(() => {
    if (!notice) return
    const timer = setTimeout(clearNotice, seconds * 1000)
    return () => clearTimeout(timer)
  }, [notice, seconds, clearNotice])
  useEffect(() => {
    if (!stream) return
    const el = video.current!
    el.srcObject = stream
    const ended = (): void => {
      clearCamera()
      setStream(undefined)
      warn('Camera disconnected.')
    }
    stream.getVideoTracks().forEach((t) => (t.onended = ended))
    return () => {
      stream.getTracks().forEach((t) => t.stop())
      el.srcObject = null
    }
  }, [stream, clearCamera])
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
  return (
    <aside
      aria-label="Camera and notices"
      className={
        'fixed top-16 z-50 max-h-[80vh] overflow-y-auto w-80 max-w-full bg-background border border-border-subtle rounded-lg shadow-lg p-md space-y-sm ' +
        (left ? 'left-2' : 'right-2')
      }
      data-public-controls
    >
      <div className="flex flex-wrap gap-xs items-center">
        <strong>
          {active
            ? accepted && cameraPending
              ? 'Notice sending to ' + target + ' · Waiting for camera'
              : (accepted ? 'Sending to ' : 'Connecting to ') + target
            : stream
              ? 'Private preview'
              : 'Camera and notices'}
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
                  startLayer('camera')
                }}
              >
                Send camera
              </Button>
              <Button
                variant="ghost"
                onClick={() => {
                  clearCamera()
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
            startLayer('notice', text.trim())
          }}
        >
          Send notice
        </Button>
      </div>
      {sending && <Button onClick={() => clearCamera()}>Clear camera</Button>}
      {notice && <Button onClick={() => clearNotice()}>Clear notice</Button>}
    </aside>
  )
}
