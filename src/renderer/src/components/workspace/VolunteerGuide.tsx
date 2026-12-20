import { useState } from 'react'
import { Button, Dialog, Textarea, Switch } from '../ui'
import { useServiceFlowStore } from '../../stores/serviceFlowStore'
import { useOutputStore } from '../../stores/outputStore'
import { usePresentationStore } from '../../stores/presentationStore'
import { useMediaStore } from '../../stores/mediaStore'
import { usePresentLive } from '../../live/usePresentLive'
import type { ProjectItem } from '../../../../shared/types'

const sample = [
  {
    title: 'Welcome',
    text: 'Welcome to our Sunday service',
    note: 'Check the audience screen before the opening welcome.'
  },
  {
    title: 'Opening song',
    text: 'We gather here in gratitude',
    note: 'Wait for the singer to begin.'
  },
  {
    title: 'Opening song',
    text: 'Together we lift our voices',
    note: 'Advance when the singer reaches the next line.'
  },
  { title: 'Reading', text: 'Psalm 23:1 · The Lord is my shepherd.', note: 'Follow the reader.' },
  { title: 'Message', text: 'A place of rest', note: 'Hold the title during the introduction.' },
  { title: 'Closing', text: 'Thank you for joining us', note: 'Leave this cue up as people exit.' }
]
type Cue = { title: string; text: string; note?: string; item?: ProjectItem; slideId?: string }
type Mode = 'Review' | 'Practise' | 'Operate'
export function VolunteerGuide({ close }: { close: () => void }): React.JSX.Element {
  const items = useServiceFlowStore((s) => s.items)
  const slides = useServiceFlowStore((s) => s.slidesByItemId)
  const output = useOutputStore((s) => s.outputMode)
  const frozen = useOutputStore((s) => s.isFrozen)
  const live = useOutputStore((s) => s.liveOutputText)
  const { presentClickedSlide } = usePresentLive()
  const [mode, setMode] = useState<Mode>('Review')
  const [index, select] = useState(0)
  const [confirm, ask] = useState(true)
  const [practice, show] = useState('')
  const [notice, notify] = useState('')
  const [notes, edit] = useState(() =>
    items
      .map((i) => (i.notes ? i.title + ' · ' + i.notes : ''))
      .filter(Boolean)
      .join('\n')
  )
  const planned: Cue[] = items.flatMap<Cue>((item) =>
    slides[item.id]?.length
      ? slides[item.id].map((s) => ({
          item,
          slideId:
            item.type === 'media' || s.duration || s.elements?.length || s.imagePath ? '' : s.id,
          title: item.title,
          text:
            item.type === 'media' || s.duration || s.elements?.length || s.imagePath
              ? 'Present this media or timed slide from the main workspace.'
              : s.text || 'Visual slide',
          note: s.notes ?? item.notes
        }))
      : [
          {
            item,
            title: item.title,
            text: 'Open the main workspace to present this item.',
            note: item.notes,
            slideId: ''
          }
        ]
  )
  const cues: Cue[] = mode === 'Practise' ? sample : planned
  const cue = cues[index]
  const next = cues[index + 1]
  function move(n: number): void {
    select(Math.max(0, Math.min(n, cues.length - 1)))
    notify('')
  }
  function send(): void {
    if (!cue || mode === 'Review') return
    if (mode === 'Practise') show(cue.text)
    else {
      const item = cue.item
      const flow = useServiceFlowStore.getState()
      const state = useOutputStore.getState()
      const media = useMediaStore.getState()
      if (
        !item ||
        !cue.slideId ||
        flow.items !== items ||
        flow.slidesByItemId !== slides ||
        state.isFrozen ||
        state.outputMode !== 'live' ||
        media.previewBackgroundMedia !== media.liveBackgroundMedia
      ) {
        notify('Check output mode, pending backgrounds and the selected cue in the main workspace.')
        return
      }
      if (confirm && !window.confirm('Send ' + cue.title + ' to Live?')) return
      flow.setActiveId(item.id)
      const p = usePresentationStore.getState()
      p.clearTransientPreviewSlides()
      p.setActiveSlideId(cue.slideId)
      presentClickedSlide(slides[item.id], cue.slideId, item.id)
    }
    if (next) move(index + 1)
    else notify('Last cue reached. Leave it displayed until the service ends.')
  }
  return (
    <Dialog
      isOpen
      title="Volunteer guide"
      size="xl"
      footer={null}
      onClose={close}
      contentProps={{
        onKeyDown: (e) => {
          if (
            e.target instanceof HTMLTextAreaElement ||
            e.target instanceof HTMLInputElement ||
            e.altKey ||
            e.ctrlKey ||
            e.metaKey
          )
            return
          if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
            e.preventDefault()
            e.stopPropagation()
            move(index + (e.key === 'ArrowRight' ? 1 : -1))
          }
        }
      }}
    >
      <div className="editor-tools">
        {(['Review', 'Practise', 'Operate'] as const).map((m) => (
          <Button
            key={m}
            size="sm"
            aria-pressed={mode === m}
            variant={mode === m ? 'primary' : 'secondary'}
            disabled={m === 'Operate' && !items.length}
            onClick={() => {
              setMode(m)
              move(0)
              ask(true)
              show('')
            }}
          >
            {m}
          </Button>
        ))}
        <span>
          {mode === 'Review'
            ? 'Read only · browse the Agenda or try the sample service.'
            : mode === 'Practise'
              ? 'Sample service · only the practice screen changes.'
              : 'Live controls · check the output before sending.'}
        </span>
      </div>
      {cue ? (
        <div className="grid gap-md my-md sm:grid-cols-2">
          <section className="min-w-0">
            <h3 className="font-bold break-words">
              Cue {index + 1} of {cues.length} · {cue.title}
            </h3>
            <p
              dir="auto"
              className="rounded-lg my-sm bg-background-secondary p-lg text-lg whitespace-pre-wrap break-words"
            >
              {cue.text}
            </p>
            <p className="break-words">{cue.note}</p>
            <div className="editor-tools my-sm">
              <Button
                size="sm"
                disabled={index === 0}
                variant="secondary"
                onClick={() => move(index - 1)}
              >
                ← Back
              </Button>
              <Button
                size="sm"
                disabled={!next}
                variant="secondary"
                onClick={() => move(index + 1)}
              >
                Next cue →
              </Button>
              {mode !== 'Review' && (
                <Button
                  size="sm"
                  disabled={mode === 'Operate' && (!cue.slideId || frozen || output !== 'live')}
                  onClick={send}
                >
                  {mode === 'Practise' ? 'Send to practice screen' : 'Send to Live'}
                </Button>
              )}
            </div>
            <p>
              Use ← and → to browse. {mode !== 'Review' ? 'Sending prepares the next cue.' : ''}
            </p>
            {mode === 'Operate' && (
              <Button
                size="sm"
                variant="secondary"
                onClick={() => useOutputStore.getState().setBlackout(output !== 'blackout')}
              >
                {output === 'blackout' ? 'Restore output' : 'Blackout'}
              </Button>
            )}
            {mode === 'Operate' && (
              <label className="editor-tools my-sm">
                <Switch
                  aria-label="Confirm each Live cue"
                  checked={confirm}
                  onCheckedChange={ask}
                />
                Confirm each Live cue
              </label>
            )}
            {notice && <p role="status">{notice}</p>}
          </section>
          <section className="min-w-0">
            <h3 className="font-bold">
              {mode === 'Practise'
                ? 'Practice screen'
                : 'Live text · ' + (frozen ? 'frozen' : output)}
            </h3>
            <p
              data-testid="guide-screen"
              dir="auto"
              className="whitespace-pre-wrap break-words text-white bg-black text-lg rounded-lg p-lg my-sm"
            >
              {mode === 'Practise'
                ? practice || 'Waiting for first cue'
                : output === 'live'
                  ? live || 'No live text'
                  : 'Text hidden'}
            </p>
            <p className="break-words">{next ? 'Coming up · ' + next.title : 'End of service'}</p>
          </section>
        </div>
      ) : (
        <p className="my-md">Choose Practise for a sample service, or open a plan from File.</p>
      )}
      <details>
        <summary className="cursor-pointer">Handover notes</summary>
        <p>Only on this computer. Copy before closing the guide. Never sent to an output.</p>
        <Textarea
          aria-label="Handover notes"
          value={notes}
          onChange={(e) => edit(e.target.value)}
        />
        <Button
          size="sm"
          onClick={() =>
            void navigator.clipboard
              .writeText(notes)
              .then(() => notify('Handover copied.'))
              .catch(() => notify('Select and copy the notes manually.'))
          }
        >
          Copy notes
        </Button>
      </details>
      <p className="mt-md text-xs">
        Close the guide to return to full controls. Remote controls and scheduled cues continue
        independently.
      </p>
    </Dialog>
  )
}
