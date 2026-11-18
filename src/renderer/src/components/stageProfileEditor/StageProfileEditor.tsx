import React, { useMemo, useState } from 'react'
import {
  applyStageProfileCommand,
  createStageProfileHistory,
  DEFAULT_STAGE_CHORD_WIDGET_OPTIONS,
  normalizeChordWidgetOptions,
  pushStageProfileCommand,
  redoStageProfileHistory,
  undoStageProfileHistory,
  STAGE_MULTI_PROFILE_CAPABILITY,
  STAGE_WIDGET_REGISTRY,
  stageWidgetLabel,
  type StageChordWidgetOptions,
  type StageWidget,
  type StageWidgetType
} from '../../../../shared/stageProfiles'
import { stableUuid } from '../../../../shared/slideDocuments/stableIds'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import {
  Dialog,
  Textarea,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '../ui'
import { useStageProfiles } from '../../hooks/useStageProfiles'
import { useCapabilityDecision } from '../../stores/entitlementStore'
import { InteractiveBoxCanvas, type InteractiveBoxItem } from '../designCanvas/InteractiveBoxCanvas'
import type { Transform } from '@shared/slideDocuments'

export interface StageProfileEditorProps {
  isOpen: boolean
  onClose: () => void
  initialProfileId?: string | null
}

/**
 * Stage profile library + visual editor (VRS-176).
 * Independent of Audience display templates / pagination.
 * Musician chords widget (VRS-183) requires multi-profile Stage entitlement to add.
 */
export function StageProfileEditor({
  isOpen,
  onClose,
  initialProfileId = null
}: StageProfileEditorProps): React.JSX.Element | null {
  if (!isOpen) return null
  return (
    <StageProfileEditorSession
      key={initialProfileId ?? 'default'}
      onClose={onClose}
      initialProfileId={initialProfileId}
    />
  )
}

function StageProfileEditorSession({
  onClose,
  initialProfileId
}: {
  onClose: () => void
  initialProfileId: string | null
}): React.JSX.Element {
  const api = useStageProfiles()
  const multiProfile = useCapabilityDecision(STAGE_MULTI_PROFILE_CAPABILITY)
  const [activeId, setActiveId] = useState<string | null>(
    () => initialProfileId ?? api.activeProfileId
  )
  const [message, setMessage] = useState<string | null>(null)
  const [importJson, setImportJson] = useState('')
  const [selectedWidgetId, setSelectedWidgetId] = useState<string | null>(null)
  const [selectedWidgetIds, setSelectedWidgetIds] = useState<string[]>([])

  const seed = useMemo(() => {
    const id = activeId ?? api.profiles[0]?.id
    return api.profiles.find((p) => p.id === id) ?? api.profiles[0]!
  }, [activeId, api.profiles])

  const [history, setHistory] = useState(() => createStageProfileHistory(seed))
  const working = history.profile
  const readOnly = working.isBuiltIn

  // Reseed history when switching profiles
  const switchProfile = (id: string): void => {
    const next = api.profiles.find((p) => p.id === id)
    if (!next) return
    setActiveId(id)
    setHistory(createStageProfileHistory(next))
    setSelectedWidgetId(null)
    setSelectedWidgetIds([])
    setMessage(null)
  }

  const selected = working.widgets.find((w) => w.id === selectedWidgetId) ?? null

  const apply = (command: Parameters<typeof applyStageProfileCommand>[1]): void => {
    if (readOnly) {
      setMessage('Built-in presets are read-only. Duplicate to edit.')
      return
    }
    setHistory((h) => pushStageProfileCommand(h, command))
  }

  const handleSave = async (): Promise<void> => {
    if (readOnly) {
      setMessage('Duplicate this preset before saving edits.')
      return
    }
    await api.saveProfile(working)
    setMessage('Saved Stage profile. Audience templates were not changed.')
  }

  const handleDuplicate = async (): Promise<void> => {
    const copy = await api.duplicate(working.id)
    if (copy) {
      switchProfile(copy.id)
      setMessage(`Duplicated as “${copy.name}”.`)
    }
  }

  const handleReset = async (): Promise<void> => {
    if (!working.isBuiltIn) {
      setMessage('Reset applies to built-in presets only.')
      return
    }
    const reset = await api.resetBuiltin(working.id)
    if (reset) {
      setHistory(createStageProfileHistory(reset))
      setMessage('Reset built-in preset to factory layout.')
    }
  }

  const handleActivate = async (): Promise<void> => {
    await api.setActive(working.id)
    setMessage(
      `Active Stage profile set to “${working.name}”. One active profile is Core Free; simultaneous multi-profile Stage windows arrive with Production capabilities later.`
    )
  }

  const handleExport = (): void => {
    const json = api.exportJson(working.id)
    if (!json) return
    void navigator.clipboard?.writeText(json)
    setMessage('Profile JSON copied to clipboard.')
  }

  const handleImport = async (): Promise<void> => {
    const result = await api.importJson(importJson)
    if (!result.ok) {
      setMessage(result.error)
      return
    }
    setImportJson('')
    switchProfile(result.profile.id)
    setMessage(`Imported “${result.profile.name}”.`)
  }

  const addWidget = (type: StageWidgetType): void => {
    if (type === 'chords' && !multiProfile.allowed) {
      setMessage(multiProfile.lockMessage || 'Musician chords require multi-profile Stage.')
      return
    }
    const widget: StageWidget = {
      id: stableUuid(`stage-widget:new:${type}`),
      type,
      x: 10,
      y: 10,
      w: 40,
      h: 20,
      zIndex: (working.widgets.reduce((m, w) => Math.max(m, w.zIndex), 0) || 0) + 1,
      visible: true,
      textStyle: { color: '#ffffff', bold: true, fontSize: 28 },
      boxStyle: {},
      overflow: 'ellipsis',
      emptyPolicy: 'placeholder',
      emptyLabel: '—',
      degradationPolicy: type === 'chords' ? 'show_degraded' : 'hide',
      ...(type === 'chords' ? { chordOptions: { ...DEFAULT_STAGE_CHORD_WIDGET_OPTIONS } } : {})
    }
    apply({ type: 'upsertWidget', widget })
    setSelectedWidgetId(widget.id)
    setSelectedWidgetIds([widget.id])
  }

  return (
    <Dialog
      isOpen
      onClose={onClose}
      title="Stage Profiles"
      size="xl"
      align="top"
      footer={
        <div className="flex flex-wrap gap-2 justify-end">
          <Button type="button" variant="ghost" onClick={onClose}>
            Close
          </Button>
          <Button type="button" variant="secondary" onClick={() => void handleActivate()}>
            Set active
          </Button>
          <Button type="button" variant="secondary" onClick={() => void handleDuplicate()}>
            Duplicate
          </Button>
          <Button
            type="button"
            variant="secondary"
            onClick={() => void handleReset()}
            disabled={!working.isBuiltIn}
          >
            Reset preset
          </Button>
          <Button type="button" variant="secondary" onClick={handleExport}>
            Export
          </Button>
          <Button type="button" onClick={() => void handleSave()} disabled={readOnly}>
            Save
          </Button>
        </div>
      }
      contentProps={{ 'data-testid': 'stage-profile-editor', 'data-capability-gate': 'none' }}
    >
      <div className="grid grid-cols-1 lg:grid-cols-[220px_1fr_260px] gap-4 min-h-[28rem]">
        <aside className="space-y-2" aria-label="Stage profile library">
          <p className="text-[10px] text-text-muted uppercase tracking-wide">Library</p>
          <ul className="space-y-1 max-h-80 overflow-auto">
            {api.profiles.map((profile) => (
              <li key={profile.id}>
                <Button
                  type="button"
                  variant="ghost"
                  className={`w-full h-auto justify-start text-left px-2 py-1.5 rounded text-sm ${
                    profile.id === working.id
                      ? 'bg-action-primary/20 text-text-primary'
                      : 'text-text-secondary'
                  }`}
                  onClick={() => switchProfile(profile.id)}
                  aria-current={profile.id === working.id ? 'true' : undefined}
                >
                  <span className="block font-medium">{profile.name}</span>
                  <span className="block text-[10px] text-text-muted font-normal">
                    {profile.isBuiltIn ? 'Built-in' : 'Custom'}
                    {profile.id === api.activeProfileId ? ' · Active' : ''}
                  </span>
                </Button>
              </li>
            ))}
          </ul>
          {!working.isBuiltIn && (
            <Button
              type="button"
              variant="ghost"
              className="w-full"
              onClick={() =>
                void api.removeCustom(working.id).then(() => switchProfile(api.activeProfileId))
              }
            >
              Delete custom
            </Button>
          )}
          <div className="pt-2 space-y-1">
            <label className="text-[10px] text-text-muted" htmlFor="stage-profile-import">
              Import JSON
            </label>
            <Textarea
              id="stage-profile-import"
              className="w-full h-20 text-xs"
              value={importJson}
              onChange={(e) => setImportJson(e.target.value)}
              aria-label="Stage profile JSON to import"
            />
            <Button
              type="button"
              variant="secondary"
              className="w-full"
              onClick={() => void handleImport()}
            >
              Import
            </Button>
          </div>
        </aside>

        <section className="space-y-3" aria-label="Stage profile canvas">
          <div className="flex flex-wrap items-center gap-2">
            <Input
              aria-label="Profile name"
              value={working.name}
              disabled={readOnly}
              onChange={(e) => apply({ type: 'patchMeta', fields: { name: e.target.value } })}
            />
            <Button
              type="button"
              variant="ghost"
              disabled={history.past.length === 0 || readOnly}
              onClick={() => setHistory((h) => undoStageProfileHistory(h))}
            >
              Undo
            </Button>
            <Button
              type="button"
              variant="ghost"
              disabled={history.future.length === 0 || readOnly}
              onClick={() => setHistory((h) => redoStageProfileHistory(h))}
            >
              Redo
            </Button>
          </div>
          <InteractiveBoxCanvas
            items={working.widgets.map((widget): InteractiveBoxItem & { widget: StageWidget } => ({
              id: widget.id,
              transform: { x: widget.x, y: widget.y, w: widget.w, h: widget.h, rotation: 0 },
              zIndex: widget.zIndex,
              locked: false,
              widget
            }))}
            referenceWidth={1920}
            referenceHeight={1080}
            safeArea={working.safeArea}
            allowRotation={false}
            readOnly={readOnly}
            stopKeyDownPropagation
            canvasTestId="stage-profile-editor-canvas"
            stageTestId="stage-profile-editor-stage"
            zoomTestId="stage-canvas-zoom"
            canvasAriaLabel="Stage profile layout canvas"
            hostClassName="relative w-full aspect-video flex-1 overflow-hidden rounded border border-border bg-black touch-none select-none outline-none"
            stageStyle={{ backgroundColor: '#000000' }}
            externalSelectionIds={selectedWidgetIds}
            onSelectionChange={(ids, primaryId) => {
              setSelectedWidgetIds(ids)
              setSelectedWidgetId(primaryId)
            }}
            onCommitTransforms={(transforms: ReadonlyMap<string, Transform>) => {
              if (readOnly) return
              for (const [widgetId, t] of transforms) {
                apply({
                  type: 'patchWidget',
                  widgetId,
                  fields: { x: t.x, y: t.y, w: t.w, h: t.h }
                })
              }
            }}
            getItemProps={({ widget }, { selected }) => ({
              className: `border text-left p-1 overflow-hidden ${
                selected ? 'border-action-primary bg-white/10' : 'border-white/20 bg-white/5'
              }`,
              'aria-label': `${stageWidgetLabel(widget.type)} widget`,
              'aria-selected': selected,
              'data-stage-widget-id': widget.id,
              style: {
                zIndex: widget.zIndex,
                opacity: widget.visible ? 1 : 0.35
              }
            })}
            renderItem={({ widget }) => (
              <span className="text-white/80 font-semibold text-[10px] block truncate">
                {stageWidgetLabel(widget.type)}
              </span>
            )}
          />
          <p className="text-[10px] text-text-muted">
            Stage layouts do not change Audience templates or pagination. Musician chords require{' '}
            <code>{STAGE_MULTI_PROFILE_CAPABILITY}</code>.
          </p>
          {message && (
            <p className="text-xs text-text-secondary" role="status">
              {message}
            </p>
          )}
        </section>

        <aside className="space-y-3" aria-label="Widget inspector">
          <p className="text-[10px] text-text-muted uppercase tracking-wide">Add widget</p>
          <div className="flex flex-wrap gap-1">
            {STAGE_WIDGET_REGISTRY.map((entry) => {
              const chordsLocked = entry.type === 'chords' && !multiProfile.allowed
              return (
                <Button
                  key={entry.type}
                  type="button"
                  variant="ghost"
                  className="text-[10px]"
                  disabled={readOnly || chordsLocked}
                  title={chordsLocked ? multiProfile.lockMessage : entry.description}
                  data-capability-gate={
                    entry.type === 'chords' ? STAGE_MULTI_PROFILE_CAPABILITY : undefined
                  }
                  onClick={() => addWidget(entry.type)}
                >
                  {entry.label}
                </Button>
              )
            })}
          </div>
          {selected ? (
            <WidgetInspector
              widget={selected}
              readOnly={readOnly}
              onChange={(fields) => apply({ type: 'patchWidget', widgetId: selected.id, fields })}
              onRemove={() => {
                apply({ type: 'removeWidget', widgetId: selected.id })
                setSelectedWidgetId(null)
                setSelectedWidgetIds([])
              }}
            />
          ) : (
            <p className="text-xs text-text-muted">Select a widget on the canvas.</p>
          )}
        </aside>
      </div>
    </Dialog>
  )
}

function WidgetInspector({
  widget,
  readOnly,
  onChange,
  onRemove
}: {
  widget: StageWidget
  readOnly: boolean
  onChange: (fields: Partial<StageWidget>) => void
  onRemove: () => void
}): React.JSX.Element {
  const num = (key: 'x' | 'y' | 'w' | 'h' | 'zIndex', value: string): void => {
    const n = Number(value)
    if (!Number.isFinite(n)) return
    onChange({ [key]: n })
  }
  return (
    <div className="space-y-2 border-t border-border pt-2">
      <p className="text-sm font-medium">{stageWidgetLabel(widget.type)}</p>
      {(['x', 'y', 'w', 'h', 'zIndex'] as const).map((key) => (
        <label key={key} className="flex items-center justify-between gap-2 text-xs">
          <span className="uppercase text-text-muted">{key}</span>
          <Input
            type="number"
            className="w-24"
            disabled={readOnly}
            value={widget[key]}
            onChange={(e) => num(key, e.target.value)}
            aria-label={`${key} percent`}
          />
        </label>
      ))}
      <label className="flex items-center gap-2 text-xs">
        {/* eslint-disable-next-line no-restricted-syntax -- vrs-103: checkbox not covered by Input */}
        <input
          type="checkbox"
          checked={widget.visible}
          disabled={readOnly}
          onChange={(e) => onChange({ visible: e.target.checked })}
        />
        Visible
      </label>
      <label className="flex flex-col gap-1 text-xs">
        <span className="text-text-muted">Empty policy</span>
        <Select
          value={widget.emptyPolicy}
          disabled={readOnly}
          onValueChange={(value) => onChange({ emptyPolicy: value as StageWidget['emptyPolicy'] })}
        >
          <SelectTrigger className="h-8 text-xs" aria-label="Empty policy">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="hide">Hide when empty</SelectItem>
            <SelectItem value="placeholder">Show placeholder</SelectItem>
          </SelectContent>
        </Select>
      </label>
      {widget.type === 'chords' ? (
        <ChordOptionsInspector
          options={normalizeChordWidgetOptions(widget.chordOptions)}
          readOnly={readOnly}
          onChange={(chordOptions) => onChange({ chordOptions })}
        />
      ) : null}
      <Button type="button" variant="ghost" disabled={readOnly} onClick={onRemove}>
        Remove widget
      </Button>
    </div>
  )
}

function ChordOptionsInspector({
  options,
  readOnly,
  onChange
}: {
  options: StageChordWidgetOptions
  readOnly: boolean
  onChange: (next: StageChordWidgetOptions) => void
}): React.JSX.Element {
  const patch = (partial: Partial<StageChordWidgetOptions>): void => {
    onChange(normalizeChordWidgetOptions({ ...options, ...partial }))
  }
  return (
    <div
      className="space-y-2 border border-border rounded p-2"
      data-testid="chord-options-inspector"
    >
      <p className="text-[10px] uppercase text-text-muted">Chord display</p>
      <label className="flex flex-col gap-1 text-xs">
        <span className="text-text-muted">Display key</span>
        <Input
          disabled={readOnly}
          value={options.displayKey ?? ''}
          placeholder="Song default"
          onChange={(e) => patch({ displayKey: e.target.value.trim() || null })}
          aria-label="Display key"
        />
      </label>
      <label className="flex flex-col gap-1 text-xs">
        <span className="text-text-muted">Capo</span>
        <Input
          type="number"
          min={0}
          disabled={readOnly}
          value={options.capo}
          onChange={(e) => patch({ capo: Number(e.target.value) || 0 })}
          aria-label="Capo frets"
        />
      </label>
      <label className="flex flex-col gap-1 text-xs">
        <span className="text-text-muted">Notation</span>
        <Select
          value={options.notationSystem}
          disabled={readOnly}
          onValueChange={(value) =>
            patch({ notationSystem: value as StageChordWidgetOptions['notationSystem'] })
          }
        >
          <SelectTrigger className="h-8 text-xs" aria-label="Notation system">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="letter">Letter</SelectItem>
            <SelectItem value="nashville">Nashville</SelectItem>
            <SelectItem value="roman">Roman</SelectItem>
          </SelectContent>
        </Select>
      </label>
      <label className="flex flex-col gap-1 text-xs">
        <span className="text-text-muted">Enharmonic</span>
        <Select
          value={options.enharmonicPrefer ?? 'auto'}
          disabled={readOnly}
          onValueChange={(value) =>
            patch({
              enharmonicPrefer: value === '#' || value === 'b' ? value : null
            })
          }
        >
          <SelectTrigger className="h-8 text-xs" aria-label="Enharmonic preference">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="auto">Auto</SelectItem>
            <SelectItem value="#">Sharps (#)</SelectItem>
            <SelectItem value="b">Flats (b)</SelectItem>
          </SelectContent>
        </Select>
      </label>
      <label className="flex flex-col gap-1 text-xs">
        <span className="text-text-muted">Content</span>
        <Select
          value={options.contentMode}
          disabled={readOnly}
          onValueChange={(value) =>
            patch({ contentMode: value as StageChordWidgetOptions['contentMode'] })
          }
        >
          <SelectTrigger className="h-8 text-xs" aria-label="Chord content mode">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="both">Lyrics + chords</SelectItem>
            <SelectItem value="chords">Chords only</SelectItem>
            <SelectItem value="lyrics">Lyrics only</SelectItem>
          </SelectContent>
        </Select>
      </label>
      <label className="flex flex-col gap-1 text-xs">
        <span className="text-text-muted">Look-ahead occurrences</span>
        <Input
          type="number"
          min={0}
          max={8}
          disabled={readOnly}
          value={options.lookAheadOccurrences}
          onChange={(e) => patch({ lookAheadOccurrences: Number(e.target.value) || 0 })}
          aria-label="Look-ahead occurrences"
        />
      </label>
      <label className="flex items-center gap-2 text-xs">
        {/* eslint-disable-next-line no-restricted-syntax -- vrs-103: checkbox not covered by Input */}
        <input
          type="checkbox"
          checked={options.showInstrumentalRows}
          disabled={readOnly}
          onChange={(e) => patch({ showInstrumentalRows: e.target.checked })}
        />
        Show instrumental rows
      </label>
      <label className="flex items-center gap-2 text-xs">
        {/* eslint-disable-next-line no-restricted-syntax -- vrs-103: checkbox not covered by Input */}
        <input
          type="checkbox"
          checked={options.showAdaptiveSuggestion}
          disabled={readOnly}
          onChange={(e) => patch({ showAdaptiveSuggestion: e.target.checked })}
        />
        Show adaptive suggestion (decorate only)
      </label>
    </div>
  )
}
