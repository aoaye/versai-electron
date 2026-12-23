import { useEffect, useState, useRef } from 'react'
import { VideoCamera, Megaphone, Minus, X, ArrowsLeftRight } from '@phosphor-icons/react'
import {
  Button,
  Input,
  SegmentedControl,
  Select,
  SelectTrigger,
  SelectValue,
  SelectItem,
  SelectContent
} from '../ui'
import { useProductionDelivery } from '../../hooks/useProductionDelivery'
import { useCameraPreview } from '../../hooks/useCameraPreview'
import { usePublicControls, type PublicTool } from './publicControls'
import type { Destination } from '../../../../shared/production'

export function Production(): React.JSX.Element | null {
  const tool = usePublicControls((s) => s.tool)
  return tool ? <PublicControls tool={tool} /> : null
}

function PublicControls({ tool }: { tool: PublicTool }): React.JSX.Element {
  const { open, minimized, minimize, close } = usePublicControls()
  const [target, choose] = useState<Destination>('Audience')
  const [left, move] = useState(false)
  const video = useRef<HTMLVideoElement>(null)
  const [error, warn] = useState('')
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
  const camera = useCameraPreview(video, clearCamera, tool === 'camera')
  const capturing = camera.status !== 'idle'
  const preview = camera.status === 'ready'
  const cameraTab = tool === 'camera'
  useEffect(() => {
    if (!notice) return
    const timer = setTimeout(clearNotice, seconds * 1000)
    return () => clearTimeout(timer)
  }, [notice, seconds, clearNotice])
  function dismiss(): void {
    if (cameraTab) {
      camera.stop()
      if (notice) {
        open('notices')
        return
      }
    } else if (capturing || notice) {
      minimize()
      return
    }
    close()
  }
  const title = cameraTab ? 'Camera' : 'Notices'
  const layers =
    sending && !cameraPending
      ? notice
        ? 'Camera and notice'
        : 'Camera'
      : notice
        ? 'Notice'
        : 'Camera'
  const sourceMissing = camera.selected && !camera.sources.some((s) => s.id === camera.selected)
  return (
    <aside
      aria-label="Public output controls"
      data-public-controls
      className={
        'fixed top-[5.5rem] z-50 max-h-[calc(100vh-6rem)] overflow-y-auto w-[22rem] max-w-[calc(100vw-1rem)] bg-background-elevated text-text-primary border border-border-subtle rounded-xl shadow-lg p-md space-y-sm text-xs ' +
        (left ? 'left-2' : 'right-2')
      }
    >
      <div className="flex items-center gap-xs">
        {cameraTab ? <VideoCamera size={17} /> : <Megaphone size={17} />}
        <strong className="mr-auto text-sm">{title}</strong>
        <Button
          size="xs"
          variant="ghost"
          title="Move to other side"
          aria-label="Move to other side"
          onClick={() => move(!left)}
        >
          <ArrowsLeftRight size={15} />
        </Button>
        {minimized ? (
          <Button size="xs" variant="ghost" onClick={() => open(tool)}>
            Expand
          </Button>
        ) : (
          <Button
            size="xs"
            variant="ghost"
            title="Minimise"
            aria-label="Minimise"
            onClick={minimize}
          >
            <Minus size={15} />
          </Button>
        )}
        {(cameraTab || (!capturing && !notice)) && (
          <Button
            size="xs"
            variant="ghost"
            title={cameraTab ? 'Stop and close camera' : 'Close notices'}
            aria-label={cameraTab ? 'Stop and close camera' : 'Close notices'}
            onClick={dismiss}
          >
            <X size={15} />
          </Button>
        )}
      </div>
      <div role="status" className="space-y-xs">
        {active && (
          <p className="font-semibold">
            {accepted ? layers + ' sending to ' + target : 'Connecting to ' + target}
          </p>
        )}
        {capturing && (
          <p className="text-text-secondary">
            {camera.status === 'requesting'
              ? 'Waiting for permission…'
              : !preview || cameraPending
                ? 'Waiting for camera…'
                : !sending
                  ? 'Private camera preview · No audio'
                  : (inset ? 'Picture in picture' : 'Full frame') + ' · Video only'}
          </p>
        )}
      </div>
      {capturing && (!cameraTab || minimized) && (
        <Button size="sm" variant="ghost" onClick={camera.stop}>
          {sending ? 'Stop camera' : 'Stop preview'}
        </Button>
      )}
      {error && <p role="alert">{error}</p>}
      {camera.error && <p role="alert">{camera.error}</p>}
      {!valid && <p>Return to live mode and unfreeze before sending.</p>}
      {active && (
        <div className="flex flex-wrap gap-xs">
          {sending && (
            <Button size="sm" onClick={clearCamera}>
              Clear camera
            </Button>
          )}
          {notice && (
            <Button size="sm" onClick={clearNotice}>
              Clear notice
            </Button>
          )}
        </div>
      )}
      <div className={minimized ? 'hidden' : 'space-y-md'}>
        <SegmentedControl
          aria-label="Public tools"
          fullWidth
          size="sm"
          value={tool}
          onChange={(id) => open(id === 'camera' ? 'camera' : 'notices')}
          items={[
            { id: 'camera', label: 'Camera' },
            { id: 'notices', label: 'Notices' }
          ]}
        />
        <div className="space-y-xs">
          <p className="text-text-secondary">
            {active ? 'Clear active layers to change destination' : 'Destination'}
          </p>
          <SegmentedControl
            aria-label="Destination"
            size="sm"
            className="[&_button:disabled]:opacity-100 [&_button:disabled]:text-text-primary [&_button[data-state=on]]:ring-1 [&_button[data-state=on]]:ring-text-link"
            fullWidth
            value={target}
            onChange={(id) => choose(id === 'Audience' ? 'Audience' : 'Stream')}
            items={['Audience', 'Stream'].map((id) => ({ id, label: id, disabled: active }))}
          />
        </div>
        <div className={cameraTab ? 'space-y-sm' : 'hidden'}>
          <div className="space-y-xs">
            <p>Camera input</p>
            <Select
              value={camera.selected || 'system-default'}
              onValueChange={(id) => camera.select(id === 'system-default' ? '' : id)}
              disabled={sending}
            >
              <SelectTrigger
                aria-label="Camera input"
                className="w-full min-w-0 disabled:opacity-100"
                title={camera.sources.find((source) => source.id === camera.selected)?.label}
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="system-default">System default</SelectItem>
                {sourceMissing && <SelectItem value={camera.selected}>Selected camera</SelectItem>}
                {camera.sources.map((source) => (
                  <SelectItem key={source.id} value={source.id}>
                    {source.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <video
            className={capturing ? 'w-full aspect-video rounded-md max-h-40 bg-black' : 'hidden'}
            ref={video}
            autoPlay
            muted
            playsInline
          />
          {capturing ? (
            <>
              <SegmentedControl
                aria-label="Camera placement"
                size="sm"
                className="[&_button:disabled]:opacity-100 [&_button:disabled]:text-text-primary [&_button[data-state=on]]:ring-1 [&_button[data-state=on]]:ring-text-link"
                fullWidth
                value={inset ? 'inset' : 'full'}
                onChange={(id) => pip(id === 'inset')}
                items={[
                  { id: 'inset', label: 'Picture in picture', disabled: sending },
                  { id: 'full', label: 'Full frame', disabled: sending }
                ]}
              />
              <div className="flex flex-wrap gap-xs">
                {!sending && (
                  <Button disabled={!valid || !preview} onClick={() => startLayer('camera')}>
                    Send camera
                  </Button>
                )}
                <Button variant="ghost" onClick={camera.stop}>
                  {sending ? 'Stop camera' : 'Stop preview'}
                </Button>
              </div>
            </>
          ) : (
            <>
              <p className="text-text-secondary">
                Preview privately before sending. Camera audio stays off.
              </p>
              <Button className="w-full" onClick={() => void camera.start()}>
                Preview camera
              </Button>
            </>
          )}
        </div>
        {!cameraTab && (
          <div className="space-y-sm">
            <label className="block">
              Public notice
              <Input value={text} maxLength={120} onChange={(e) => write(e.target.value)} />
            </label>
            <label className="block">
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
              onClick={() => startLayer('notice', text.trim())}
            >
              Send notice
            </Button>
          </div>
        )}
      </div>
    </aside>
  )
}
