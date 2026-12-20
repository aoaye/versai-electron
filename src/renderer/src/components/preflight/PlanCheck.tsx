import { useEffect, useState } from 'react'
import { Button, Dialog } from '../ui'
import { useServiceFlowStore } from '../../stores/serviceFlowStore'
import { useSettingsStore } from '../../stores/settingsStore'
import {
  filesToCheck,
  inspectDependencies,
  replaceInDraft,
  type Dependency
} from '../../agenda/dependencies'
import { normalizeMediaPathForMatch as key, classifyMediaPath } from '../../../../shared/mediaPath'
import { toLocalFileUrl } from '../../../../shared/utils'
import type { FileCheck } from '../../../../shared/servicePackage'

function availableFont(family: string): boolean | undefined {
  try {
    if (!document.fonts || document.fonts.status !== 'loaded') return undefined
    const context = document.createElement('canvas').getContext('2d')
    if (!context) return undefined
    const test = 'VersAI Wiml 123'
    for (const fallback of ['monospace', 'serif']) {
      context.font = '24px ' + fallback
      const width = context.measureText(test).width
      context.font = '24px ' + JSON.stringify(family) + ',' + fallback
      if (context.measureText(test).width !== width) return true
    }
    return false
  } catch {
    return undefined
  }
}

export function PlanCheck({
  onClose,
  onChange
}: {
  onClose: () => void
  onChange: () => void
}): React.JSX.Element {
  const items = useServiceFlowStore((s) => s.items)
  const slidesByItemId = useServiceFlowStore((s) => s.slidesByItemId)
  const [results, setResults] = useState<Dependency[]>()
  const [known] = useState(() => new Map<string, FileCheck>())
  const [retry, setRetry] = useState(0)
  const [error, setError] = useState('')
  const [choice, setChoice] = useState<{ ref: Dependency; file: FileCheck }>()
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    let active = true
    async function scan(): Promise<void> {
      const installed = await window.api.bible.getInstalled().catch(() => null)
      if (!active) return
      const settings = useSettingsStore.getState()
      const refs = inspectDependencies(
        { items, slidesByItemId, activeId: '' },
        {
          translations:
            installed?.success && installed.data
              ? new Set(installed.data.map((t) => t.id))
              : undefined,
          assignments: settings.displayTemplateAssignments,
          templates: new Set(settings.displayTemplates.map((t) => t.id)),
          font: availableFont
        }
      )
      const files = filesToCheck(refs, known)
      for (let pos = 0; pos < files.length; pos += 16) {
        const response = await window.api.project.checkFiles(files.slice(pos, pos + 16))
        if (!active) return
        for (const result of response.data ?? []) known.set(key(result.file), result)
      }
      setResults(
        refs.map((ref) =>
          ref.kind === 'media'
            ? { ...ref, status: known.get(key(ref.label))?.status ?? 'unavailable' }
            : ref
        )
      )
    }
    void scan().catch(() => {
      if (active) setError('Could not complete the check. Try again.')
    })
    return () => {
      active = false
    }
  }, [items, slidesByItemId, retry, known])
  async function repair(ref: Dependency, all?: boolean): Promise<void> {
    setBusy(true)
    setError('')
    try {
      const path = choice?.file.file ?? (await window.api.fs.selectFile()).data
      if (!path) return
      const file = (await window.api.project.checkFiles([path])).data?.[0]
      if (
        !file ||
        !['verified', 'present'].includes(file.status) ||
        classifyMediaPath(path) !== classifyMediaPath(ref.label)
      )
        throw new Error('Choose a readable replacement of the same type.')
      const current = useServiceFlowStore.getState()
      if (current.items !== items || current.slidesByItemId !== slidesByItemId)
        throw new Error('The plan changed. Check again.')
      if (!choice) {
        setChoice({ ref, file })
        return
      }
      if (file.modified !== choice.file.modified || file.bytes !== choice.file.bytes)
        throw new Error('The replacement changed. Choose it again.')
      const draft = replaceInDraft(current, ref, path, !!all)
      known.delete(key(path))
      setResults(undefined)
      setChoice(undefined)
      current.commitDraft(draft)
      onChange()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not check the replacement.')
    } finally {
      setBusy(false)
    }
  }
  const issues = results?.filter((r) => r.status !== 'verified' && r.status !== 'present')
  const count = choice
    ? new Set(
        results
          ?.filter((r) => r.kind === 'media' && key(r.label) === key(choice.ref.label))
          .map((r) => r.itemId)
      ).size
    : 0
  return (
    <Dialog
      isOpen
      title="Check plan dependencies"
      onClose={() => {
        if (!busy) onClose()
      }}
      footer={
        <>
          <Button
            variant="secondary"
            disabled={busy}
            onClick={() => {
              if (choice) {
                setChoice(undefined)
                setError('')
              } else onClose()
            }}
          >
            {choice ? 'Cancel' : 'Close'}
          </Button>
          {choice ? (
            <>
              <Button disabled={busy} onClick={() => void repair(choice.ref, false)}>
                This cue
              </Button>
              {count > 1 && (
                <Button disabled={busy} onClick={() => void repair(choice.ref, true)}>
                  All {count} cues
                </Button>
              )}
            </>
          ) : (
            <Button
              disabled={busy}
              onClick={() => {
                known.clear()
                setError('')
                setResults(undefined)
                setRetry((v) => v + 1)
              }}
            >
              Check again
            </Button>
          )}
        </>
      }
    >
      <div className="max-h-[55vh] overflow-auto flex flex-col gap-sm text-sm break-words">
        {error && <p role="alert">{error}</p>}
        {choice ? (
          <>
            <p>
              Replace {choice.ref.label} with {choice.file.file} in this draft. Live and the library
              stay unchanged.
            </p>
            {classifyMediaPath(choice.file.file) === 'image' ? (
              <img
                className="max-h-48 object-contain"
                src={toLocalFileUrl(choice.file.file)}
                alt="Replacement preview"
              />
            ) : (
              <video
                controls
                muted
                preload="metadata"
                className="max-h-48"
                src={toLocalFileUrl(choice.file.file)}
              />
            )}
          </>
        ) : !results ? (
          <p>Checking this plan…</p>
        ) : (
          <>
            <p>
              {items.length} cues · {issues?.length} issues ·{' '}
              {results.filter((r) => r.status === 'verified').length} verified ·{' '}
              {results.filter((r) => r.status === 'present').length} present without checksum
            </p>
            {issues?.map((ref, i) => {
              const index = items.findIndex((item) => item.id === ref.itemId)
              return (
                <div key={i} className="border-t border-border-subtle py-xs">
                  <strong>
                    #{index + 1} {items[index]?.title} {ref.slide ? '· Slide ' + ref.slide : ''}
                  </strong>
                  <p>
                    {ref.blocking ? 'Blocks this cue' : 'Warning'} · {ref.kind} · {ref.status}
                  </p>
                  <p>{ref.label}</p>
                  {ref.kind === 'media' && classifyMediaPath(ref.label) ? (
                    <Button disabled={busy} variant="secondary" onClick={() => void repair(ref)}>
                      Choose replacement
                    </Button>
                  ) : (
                    <p>
                      {ref.kind === 'translation'
                        ? 'Install the translation or choose another reading.'
                        : ref.kind === 'font'
                          ? 'Install the font or choose a fallback in the editor.'
                          : ref.kind === 'template'
                            ? 'Choose another display template in Settings.'
                            : 'Prepare a replacement in the Agenda.'}
                    </p>
                  )}
                </div>
              )
            })}
          </>
        )}
      </div>
    </Dialog>
  )
}
