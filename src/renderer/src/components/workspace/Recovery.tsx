import { useState, useEffect } from 'react'
import { Button, Dialog, Input } from '../ui'
import {
  useSettingsStore,
  useServiceFlowStore,
  usePresentationStore,
  useOutputStore,
  useMediaStore
} from '../../stores'
import { openEnabledOutputWindows } from '../../outputs/openEnabledOutputs'
import { syncOutputPayloads } from '../../outputs/syncOutputPayloads'
import { cueCode, routingProblem, type Venue } from '../../../../shared/venue'
import type { DisplayInfo } from '../../../../shared/types'

export function Recovery({
  screens,
  held,
  setHeld,
  close,
  exportService
}: {
  screens: DisplayInfo[]
  held: boolean
  setHeld: (value: boolean) => void
  close: () => void
  exportService: () => void
}): React.JSX.Element {
  const {
    venues = [],
    outputs,
    stageRoutes,
    stageProfiles,
    outputAspectRatio,
    updateSettings
  } = useSettingsStore()
  const { items, slidesByItemId: slides, liveId } = useServiceFlowStore()
  const { liveSlideId, liveSlides } = usePresentationStore()
  const { setBlackout, setLogoOnly, isFrozen, isBlackout, testUntil } = useOutputStore()
  const [name, rename] = useState('')
  const [code, enter] = useState('')
  const [message, report] = useState('')
  const [busy, working] = useState(false)
  const item = items.findIndex((i) => i.id === liveId)
  const slide = slides[liveId]?.findIndex((s) => s.id === liveSlideId) ?? -1
  const current =
    !isFrozen &&
    slide >= 0 &&
    slides[liveId][slide].text === liveSlides.find((s) => s.id === liveSlideId)?.text
      ? cueCode(items, slides, item, slide)
      : ''
  const [index, pos] = code.split('-').map((x) => Number(x) - 1)
  const match = !!code && code === cueCode(items, slides, index, pos)
  useEffect(() => {
    if (!testUntil) return
    const timer = setTimeout(
      () => useOutputStore.setState({ testUntil: undefined }),
      Math.max(0, testUntil - Date.now())
    )
    return () => clearTimeout(timer)
  }, [testUntil])
  function stopTest(): void {
    useOutputStore.setState({ testUntil: undefined })
  }
  async function run(action: () => Promise<void>): Promise<void> {
    working(true)
    report('')
    try {
      await action()
    } catch {
      setHeld((await window.api.window.standby?.().catch(() => true)) ?? true)
      report('Could not complete the action. Check the physical outputs and saved settings.')
    } finally {
      working(false)
    }
  }
  async function standby(next: boolean): Promise<void> {
    if (
      !window.confirm(
        next
          ? 'Stop NDI and close all display windows on this computer?'
          : 'Confirm that the other computer is disconnected from the displays and its NDI sender has stopped.'
      )
    )
      return
    stopTest()
    useMediaStore.getState().setLivePlayback({ isPlaying: false, isMuted: true })
    setBlackout(true)
    const result = await window.api.window.standby!(next)
    setHeld(result)
    if (!result) syncOutputPayloads()
    report(
      result
        ? 'Displays released. Verify the switcher before handing over.'
        : 'Standby released. Reconnect in blackout, then take the reviewed cue manually.'
    )
  }
  function snapshot(): Venue {
    return { name: name.trim(), screens, outputs: outputs!, stageRoutes, aspect: outputAspectRatio }
  }
  function problem(v: Venue): string {
    return routingProblem(
      v,
      screens,
      stageProfiles.profiles.map((p) => p.id)
    )
  }
  async function restore(v: Venue, apply: boolean): Promise<void> {
    if (await window.api.window.standby!()) {
      setHeld(true)
      return
    }
    const reason = problem(v)
    if (reason) {
      report(reason)
      return
    }
    if (
      !window.confirm(
        'Reconnect enabled displays in blackout? Existing display windows will close.'
      )
    )
      return
    await standbyReconnect(v, apply)
  }
  async function standbyReconnect(v: Venue, apply: boolean): Promise<void> {
    stopTest()
    setBlackout(true)
    useMediaStore.getState().setLivePlayback({ isPlaying: false, isMuted: true })
    setHeld(await window.api.window.standby!(true))
    const stageRoutes = {
      ...v.stageRoutes,
      routes: v.stageRoutes.routes.map((r) =>
        r.enabled ? { ...r, bindingStatus: 'available' as const } : r
      )
    }
    const connected = await window.api.display.getScreens()
    if (
      !connected.success ||
      !connected.data ||
      routingProblem(
        v,
        connected.data,
        stageProfiles.profiles.map((p) => p.id)
      )
    )
      throw new Error()
    await updateSettings({
      outputs: v.outputs,
      stageRoutes,
      ...(apply ? { outputAspectRatio: v.aspect } : {})
    })
    if (!useOutputStore.getState().isBlackout) throw new Error()
    setHeld(await window.api.window.standby!(false))
    setBlackout(true)
    await openEnabledOutputWindows(v.outputs, { stageProfiles, stageRoutes })
    syncOutputPayloads()
    const result = await window.api.window.getOpenOutputWindows?.()
    const open = result?.data
    const missing =
      !open ||
      (!!v.outputs.audience.enabled && !open.audience) ||
      (!!v.outputs.stream.enabled && !open.stream) ||
      (stageRoutes.routes.some((r) => r.enabled) && !open.stage)
    report(
      missing
        ? 'Check missing windows and Stage permissions.'
        : 'Check each display with the test pattern. Restart NDI separately if needed.'
    )
  }
  return (
    <Dialog
      isOpen
      title="Venue and recovery"
      size="xl"
      footer={null}
      onClose={() => {
        if (!busy) {
          stopTest()
          close()
        }
      }}
    >
      <div className="space-y-md">
        <p role="status" className="text-sm font-semibold">
          {message ||
            (held ? 'Displays on standby' : 'Check physical connections before changing outputs.')}
        </p>
        <fieldset disabled={busy} className="space-y-sm">
          <h3 className="font-semibold">Venue displays</h3>
          <p className="text-sm">
            {screens
              .map((s) => s.label + ' · ' + s.bounds.width + '×' + s.bounds.height)
              .join(' / ') || 'No screens detected'}
          </p>
          <div className="flex gap-xs flex-wrap">
            <Input
              className="max-w-56"
              aria-label="Venue name"
              placeholder="Venue name"
              maxLength={60}
              value={name}
              onChange={(e) => rename(e.target.value)}
            />
            <Button
              disabled={
                !outputs ||
                !name.trim() ||
                venues.some((v) => v.name.toLowerCase() === name.trim().toLowerCase())
              }
              onClick={() =>
                void run(async () => {
                  const venue = snapshot()
                  await updateSettings({ venues: [...venues, venue] })
                  rename('')
                  report('Saved display settings on this computer.')
                })
              }
            >
              Save venue
            </Button>
            <Button
              disabled={!outputs || held || isFrozen}
              onClick={() => void run(() => restore(snapshot(), false))}
            >
              Reconnect displays
            </Button>
          </div>
          {venues.map((v) => (
            <div className="flex gap-sm items-center flex-wrap" key={v.name}>
              <span className="break-all flex-1">{v.name}</span>
              <Button disabled={held || isFrozen} onClick={() => void run(() => restore(v, true))}>
                Apply venue
              </Button>
              <Button
                variant="ghost"
                onClick={() =>
                  void run(async () => {
                    if (window.confirm('Remove ' + v.name + '?'))
                      await updateSettings({ venues: venues.filter((x) => x !== v) })
                  })
                }
              >
                Remove
              </Button>
            </div>
          ))}
          <p className="text-sm">
            Reconnect closes existing displays and stops NDI. Check assignments in Settings →
            Outputs. Unfreeze before testing.
          </p>
          <div className="flex flex-wrap gap-xs">
            <Button
              disabled={held || isFrozen}
              onClick={() => {
                stopTest()
                setBlackout(true)
              }}
            >
              Blackout
            </Button>
            <Button
              disabled={held || isFrozen || !isBlackout}
              onClick={() => {
                if (testUntil) stopTest()
                else useOutputStore.setState({ testUntil: Date.now() + 10000 })
              }}
            >
              {testUntil ? 'Stop test' : 'Test displays for 10s'}
            </Button>
            <Button
              disabled={held || isFrozen}
              onClick={() => {
                if (
                  window.confirm('Show the configured logo on all displays and pause live media?')
                ) {
                  stopTest()
                  useMediaStore.getState().setLivePlayback({ isPlaying: false, isMuted: true })
                  setLogoOnly(true)
                }
              }}
            >
              Emergency logo
            </Button>
          </div>
          <h3 className="font-semibold">Offline handover</h3>
          <p className="text-sm">
            Open a portable copy on the standby computer. Isolate its outputs at the switcher.
            Release the primary before enabling the other computer. A lost connection alone is
            insufficient.
          </p>
          <Button onClick={exportService}>Export portable service</Button>
          <p className="break-words">
            Current Agenda cue · <strong>{current || 'No matching live slide'}</strong>
          </p>
          <div className="flex flex-wrap gap-xs">
            <Input
              className="max-w-56"
              maxLength={40}
              aria-label="Cue code"
              value={code}
              placeholder="Cue code from primary"
              onChange={(e) => enter(e.target.value.trim().toUpperCase())}
            />
            <Button
              disabled={!match || !held}
              onClick={() => {
                useServiceFlowStore.getState().setActiveId(items[index].id)
                const p = usePresentationStore.getState()
                p.clearTransientPreviewSlides()
                p.setActiveSlideId(slides[items[index].id][pos].id)
                report('Selected in Preview. Review before enabling displays.')
              }}
            >
              Preview cue
            </Button>
          </div>
          {code && (
            <p>
              {match
                ? items[index].title + ' · slide ' + (pos + 1)
                : 'Check the code and the service copy.'}
            </p>
          )}
          <Button onClick={() => void run(() => standby(!held))}>
            {held ? 'Release standby' : 'Enter display standby'}
          </Button>
        </fieldset>
      </div>
    </Dialog>
  )
}
