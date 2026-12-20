import { useServiceStartPromptStore } from '../../stores/serviceStartPromptStore'
import { getScriptureAutomationSuppression } from '../../../../shared/liveSuggestions/scriptureAutomationExecutor'
import { usePresentationStore } from '../../stores/presentationStore'
import { useEffectEvent, useEffect, useState, useRef } from 'react'
import type { ProjectItem } from '../../../../shared/types'
import {
  runningOrder,
  elapsed,
  advance,
  printRows,
  type Run
} from '../../../../shared/runningOrder'
import { formatCountdownSeconds as duration } from '../../../../shared/timeFormat'
import { useServiceFlowStore } from '../../stores/serviceFlowStore'
import { useOutputStore } from '../../stores/outputStore'
import { useMediaStore } from '../../stores/mediaStore'
import { Button, Dialog, Input } from '../ui'

function printPlan(items: ProjectItem[], internal: boolean): void {
  const frame = document.createElement('iframe')
  frame.style.cssText = 'position:fixed;left:-200vw;top:0;width:800px;height:1000px;border:none'
  document.body.append(frame)
  const doc = frame.contentDocument!
  doc.title = internal ? 'Operator running order' : 'Order of service'
  const heading = doc.createElement('h1')
  heading.textContent = doc.title
  const table = doc.createElement('table')
  table.style.width = '100%'
  doc.body.append(heading, table)
  for (const row of [
    ['Time', 'Item', 'Duration', ...(internal ? ['Owner', 'Instructions'] : [])],
    ...printRows(items, internal)
  ]) {
    const tr = table.insertRow()
    tr.style.breakInside = 'avoid'
    for (const value of row) {
      const cell = tr.insertCell()
      cell.style.cssText =
        'padding:8px;white-space:pre-wrap;overflow-wrap:anywhere;border-bottom:1px solid #ccc'
      cell.textContent = value
    }
  }
  frame.contentWindow!.onafterprint = () => frame.remove()
  frame.contentWindow!.print()
}

const clock = (ms: number): string =>
  new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
type Props = {
  items: ProjectItem[]
  save: (items: ProjectItem[]) => void
  take: (id: string) => void
  close: () => void
}
export function RunningOrder({ items, save, take, close }: Props): React.JSX.Element {
  const [draft, setDraft] = useState(items)
  const [base, setBase] = useState(items)
  const [group, setGroup] = useState<'all' | 'pre' | 'post'>('all')
  const [run, setRun] = useState<Run | null>(null)
  const [live, setLive] = useState(false)
  const [message, setMessage] = useState('')
  const [now, setNow] = useState(Date.now)
  const [compact, setCompact] = useState(false)
  const last = useRef(0)
  const transitioning = useRef(false)
  const armed = useRef(false)
  const form = useRef<HTMLFormElement>(null)
  const list = group === 'all' ? draft : draft.filter((i) => i.timing?.loopGroup === group)
  const index = run?.index ?? 0
  const current = list[index]
  const spent = run ? elapsed(run, now) : 0
  const limit = (current?.timing?.minutes ?? 0) * 60000 + (run?.extra ?? 0)
  const remaining = limit - spent
  const rest = runningOrder(
    list.slice(index + (run ? 1 : 0)),
    now + (run ? Math.max(remaining, 0) : 0)
  )
  const finish = rest.at(-1)?.end ?? now + Math.max(remaining, 0)
  const dirty = draft !== base
  const conflict = base !== items
  const repeat = group !== 'all'
  const update = (id: string, patch: ProjectItem['timing']): void =>
    setDraft(draft.map((i) => (i.id === id ? { ...i, timing: { ...i.timing, ...patch } } : i)))
  function stop(reason: string): void {
    armed.current = false
    setLive(false)
    setMessage(reason)
    setCompact(false)
    setRun((prev) => prev && { ...prev, elapsed: elapsed(prev, Date.now()), since: null })
  }
  function safe(): boolean {
    const output = useOutputStore.getState()
    const media = useMediaStore.getState()
    const flow = useServiceFlowStore.getState()
    return (
      getScriptureAutomationSuppression().pauseLabel(Date.now()) === 'Pause Auto-Live' &&
      flow.items === base &&
      output.outputMode === 'live' &&
      !output.isFrozen &&
      !media.previewBackgroundMedia &&
      !media.liveBackgroundMedia &&
      list.every(
        (i) => i.type !== 'media' && i.timing?.minutes && flow.slidesByItemId[i.id]?.length
      )
    )
  }
  function cue(next: Run): void {
    const item = list[next.index]
    if (!item) {
      stop('Finished. The last output stays on screen.')
      setRun(next)
      return
    }
    if (armed.current) {
      if (!safe()) {
        stop('Automatic cues stopped. Check the plan, backgrounds and output mode.')
        return
      }
      transitioning.current = true
      try {
        take(item.id)
      } finally {
        transitioning.current = false
      }
    }
    setRun(next)
    last.current = Date.now()
    setNow(last.current)
  }
  function start(send: boolean): void {
    if (!form.current?.reportValidity() || conflict) return
    if (send && (!safe() || dirty)) {
      setMessage(
        'Save timing first. Live automation needs timed items with prepared slides, normal Live mode and no media backgrounds.'
      )
      return
    }
    if (
      send &&
      !window.confirm(
        'Send the first slide of each timed item to Live now? ' +
          (repeat ? 'This group repeats until stopped.' : 'The final slide stays on screen.')
      )
    )
      return
    armed.current = send
    setLive(send)
    setMessage('')
    cue({ index: 0, elapsed: 0, since: Date.now(), extra: 0, actual: [] })
  }
  useEffect(() => {
    if (!live || !armed.current) return
    const check = (): void => {
      if (!armed.current || transitioning.current) return
      if (!safe() || useServiceFlowStore.getState().liveId !== current?.id)
        stop('Automatic cues stopped after an output or plan change.')
    }
    const slides = useServiceFlowStore.getState().slidesByItemId
    const off = [
      usePresentationStore.subscribe((next, prev) => {
        if (
          armed.current &&
          !transitioning.current &&
          (prev.liveSlideId !== next.liveSlideId || prev.liveSlides !== next.liveSlides)
        )
          stop('Manual cue detected. Automatic cues stopped.')
      }),
      useServiceFlowStore.subscribe((next) => {
        if (armed.current && slides !== next.slidesByItemId)
          stop('Slides changed. Automatic cues stopped.')
      }),
      useServiceFlowStore.subscribe(check),
      useOutputStore.subscribe(check),
      useMediaStore.subscribe(check)
    ]
    const suspend = (): void => {
      if (document.hidden) stop('Automatic cues stopped while the workspace was hidden.')
    }
    document.addEventListener('visibilitychange', suspend)
    return () => {
      off.forEach((f) => f())
      document.removeEventListener('visibilitychange', suspend)
    }
  })
  const tick = useEffectEvent(() => {
    if (!run || run.since === null || !current) return
    const now = Date.now()
    const remaining = limit - elapsed(run, now)
    setNow(now)
    if (live && getScriptureAutomationSuppression().pauseLabel(now) !== 'Pause Auto-Live') {
      stop('Automatic cues stopped by the operator.')
      return
    }
    if (live && useServiceStartPromptStore.getState().open && remaining <= 0) {
      stop('Automatic cues stopped while waiting for service confirmation.')
      return
    }
    if (live && (now - last.current > 4000 || now < last.current)) {
      stop('Automatic cues stopped after an interruption.')
      return
    }
    last.current = now
    if (limit > 0 && remaining <= 0 && (!live || armed.current))
      cue(advance(run, list.length, repeat, now))
  })
  useEffect(() => {
    if (!run || run.since === null) return
    const timer = setInterval(() => tick(), 500)
    return () => clearInterval(timer)
  }, [run])
  function leave(): void {
    if (
      ((run && current) || dirty) &&
      !window.confirm(
        run
          ? 'End timing and close the review? Live will stay unchanged.'
          : 'Discard timing changes?'
      )
    )
      return
    armed.current = false
    close()
  }
  const transport = run && current && (
    <div className="editor-tools text-sm">
      <strong className="truncate max-w-56" title={current.title}>
        {live ? 'Auto Live' : 'Rehearsal'} · {current.title}
      </strong>
      <span className="tabular-nums">
        {duration(Math.floor(spent / 1000))} elapsed ·{' '}
        {limit ? duration(Math.ceil(remaining / 1000)) + ' left' : 'Untimed'}
      </span>
      <Button
        size="sm"
        onClick={() => {
          const time = Date.now()
          last.current = time
          setNow(time)
          setRun({ ...run, elapsed: elapsed(run, time), since: run.since === null ? time : null })
        }}
      >
        {run.since === null ? 'Resume' : 'Hold'}
      </Button>
      <Button size="sm" onClick={() => setRun({ ...run, extra: run.extra + 60000 })}>
        +1 min
      </Button>
      <Button
        size="sm"
        disabled={live && run.since === null}
        onClick={() => cue(advance(run, list.length, repeat, Date.now()))}
      >
        Skip
      </Button>
      <Button
        size="sm"
        onClick={() => stop('Timing stopped. Remaining controls run in rehearsal only.')}
      >
        Stop
      </Button>
      <Button size="sm" onClick={() => setCompact(!compact)}>
        {compact ? 'Details' : 'Minimise'}
      </Button>
    </div>
  )
  if (compact && transport)
    return (
      <div className="fixed bottom-10 left-4 right-4 z-[105] rounded-lg border border-border bg-background-elevated p-sm shadow-lg">
        {transport}
      </div>
    )
  return (
    <Dialog
      isOpen
      title="Running order"
      size="xl"
      onClose={leave}
      footer={null}
      headerExtra={transport || undefined}
    >
      {message && <p role="status">{message}</p>}
      {conflict && <p role="alert">The Agenda changed. Reopen the running order before editing.</p>}
      <form
        ref={form}
        onSubmit={(e) => {
          e.preventDefault()
          if (!conflict && !run) {
            save(draft)
            setBase(draft)
            setMessage('Timing applied to the Agenda.')
          }
        }}
      >
        <div className="editor-tools mb-sm">
          {!run &&
            (['all', 'pre', 'post'] as const).map((g) => (
              <Button
                type="button"
                key={g}
                size="sm"
                variant={group === g ? 'primary' : 'secondary'}
                onClick={() => setGroup(g)}
              >
                {g === 'all'
                  ? 'Full service'
                  : g === 'pre'
                    ? 'Pre-service loop'
                    : 'Post-service loop'}
              </Button>
            ))}
          {current && (
            <span>
              {repeat ? 'Cycle ends' : 'Projected finish'} {clock(finish)}
              {list.slice(index).some((i) => !i.timing?.minutes) ? ' · excludes untimed items' : ''}
            </span>
          )}
        </div>
        {!run && (
          <p>
            Times are local planning targets. Timers advance by duration. Untimed items wait for
            Skip. Assign loop groups in Full service.
          </p>
        )}
        {!list.length && <p>No items in this group.</p>}
        {list.map((i, n) => (
          <div
            key={i.id}
            className="border-b border-border-subtle py-sm flex flex-wrap items-end gap-sm"
          >
            <strong className="min-w-32 flex-1 break-words">
              {n + 1}. {i.title}
            </strong>
            {run ? (
              <span>
                {i.timing?.owner} · {i.timing?.minutes ?? '—'} min planned ·{' '}
                {run.actual[n] !== undefined
                  ? duration(Math.round(run.actual[n] / 1000)) + ' actual'
                  : n === index
                    ? 'Current'
                    : 'Waiting'}
              </span>
            ) : (
              <>
                <Input
                  label="Owner"
                  className="w-36"
                  maxLength={120}
                  value={i.timing?.owner ?? ''}
                  onChange={(e) => update(i.id, { owner: e.target.value })}
                />
                <Input
                  label="Start"
                  type="time"
                  value={i.timing?.start ?? ''}
                  onChange={(e) => update(i.id, { start: e.target.value || undefined })}
                />
                <Input
                  label="Minutes"
                  className="w-24"
                  type="number"
                  min={1}
                  max={1440}
                  value={i.timing?.minutes ?? ''}
                  onChange={(e) =>
                    update(i.id, { minutes: e.target.value ? Number(e.target.value) : undefined })
                  }
                />
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() =>
                    update(i.id, {
                      loopGroup:
                        i.timing?.loopGroup === 'pre'
                          ? 'post'
                          : i.timing?.loopGroup === 'post'
                            ? undefined
                            : 'pre'
                    })
                  }
                >
                  {i.timing?.loopGroup === 'pre'
                    ? 'Pre-service'
                    : i.timing?.loopGroup === 'post'
                      ? 'Post-service'
                      : 'No loop'}
                </Button>
              </>
            )}
          </div>
        ))}
        <div className="editor-tools mt-md">
          {run ? (
            <Button
              type="button"
              onClick={() => {
                armed.current = false
                setLive(false)
                setRun(null)
                setMessage('')
              }}
            >
              End review
            </Button>
          ) : (
            <>
              <Button type="submit" disabled={!dirty || conflict}>
                Apply timing
              </Button>
              <Button
                type="button"
                disabled={!list.length || conflict}
                variant="secondary"
                onClick={() => start(false)}
              >
                Rehearse
              </Button>
              <Button
                type="button"
                disabled={!list.length || conflict || dirty}
                variant="secondary"
                onClick={() => start(true)}
              >
                Start Auto Live…
              </Button>
              <Button type="button" variant="ghost" onClick={() => printPlan(list, false)}>
                Print congregation copy
              </Button>
              <Button type="button" variant="ghost" onClick={() => printPlan(list, true)}>
                Print operator copy
              </Button>
            </>
          )}
        </div>
      </form>
    </Dialog>
  )
}
