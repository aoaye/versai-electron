import { useState } from 'react'
import { validClip, type Clip } from '../../../../shared/clip'
import { useMediaStore } from '../../stores/mediaStore'
import { Button, Dialog, Input, Switch } from '../ui'
export function ClipEditor({
  duration,
  clip
}: {
  duration: number
  clip?: Clip
}): React.JSX.Element {
  const [draft, set] = useState<Clip>()
  const defaults = { start: 0, end: duration, level: 100, fade: 0, rewind: false }
  return (
    <>
      <Button
        size="sm"
        variant="ghost"
        disabled={!Number.isFinite(duration) || duration < 0.25}
        onClick={() => set(clip ?? defaults)}
      >
        {clip ? 'Edit clip' : 'Clip'}
      </Button>
      {draft && (
        <Dialog isOpen title="Clip playback" onClose={() => set(undefined)} footer={null}>
          <p>
            Applies to this file for this session. Loop repeats the selected range. The original
            stays unchanged.
          </p>
          <div className="grid grid-cols-2 gap-md my-md">
            {(['start', 'end', 'level', 'fade'] as const).map((key, i) => (
              <label key={key}>
                {['Start (s)', 'End (s)', 'Volume (%)', 'Fade out (s)'][i]}
                <Input
                  type="number"
                  step="any"
                  min={0}
                  value={Number.isFinite(draft[key]) ? draft[key] : ''}
                  onChange={(e) => set({ ...draft, [key]: e.target.valueAsNumber })}
                />
              </label>
            ))}
          </div>
          <label className="flex items-center gap-sm">
            <Switch
              checked={draft.rewind}
              onCheckedChange={(rewind) => set({ ...draft, rewind })}
            />
            Return to start when finished
          </label>
          {!validClip(draft, duration) && (
            <p role="alert">
              Choose at least 0.25 seconds within the file, a fade within that range and volume from
              0 to 100%.
            </p>
          )}
          <div className="flex justify-end gap-sm mt-md">
            <Button
              variant="ghost"
              onClick={() => {
                useMediaStore.getState().configureClip(undefined)
                set(undefined)
              }}
            >
              Reset clip
            </Button>
            <Button
              disabled={!validClip(draft, duration)}
              onClick={() => {
                useMediaStore.getState().configureClip(draft)
                set(undefined)
              }}
            >
              Apply clip
            </Button>
          </div>
        </Dialog>
      )}
    </>
  )
}
