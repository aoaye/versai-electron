import { useCallback, useMemo, useRef, useState } from 'react'
import { CaretDown } from '@phosphor-icons/react'
import {
  baseAspectTarget,
  ensureVariantForTarget,
  exportDisplayTemplateJson,
  findMissingFonts,
  findVariantForTarget,
  materializeVariant,
  overriddenRegionKeys,
  resolvePaginationAuthority,
  targetDimensions,
  transformToRegionPatch,
  validateRegionGeometry,
  type DisplayAspectTarget,
  type DisplayTemplateRegion,
  type DisplayTemplateRegionRole
} from '@shared/displayTemplates'
import type { Transform } from '@shared/slideDocuments'
import { stableUuid } from '../../../../shared/slideDocuments/stableIds'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { Dialog, Dropdown, Modal, Tabs } from '../ui'
import { TextBoxInspector } from '../workspace/TextBoxInspector'
import { isTextEntryTarget, useKeyboardScope, type KeyboardScopeHandlers } from '../../keyboard'
import { useDisplayTemplateEditorHistory } from '../../hooks/useDisplayTemplateEditorHistory'
import { useDisplayTemplates } from '../../hooks/useDisplayTemplates'
import { useCanvasElementSelection } from '../designCanvas/useCanvasElementSelection'
import { AspectSwitcher } from './AspectSwitcher'
import { AssignmentMatrix } from './AssignmentMatrix'
import { DisplayRegionCanvas } from './DisplayRegionCanvas'
import { MultiOutputPreview } from './MultiOutputPreview'
import { RegionFitInspector } from './RegionFitInspector'
import { RegionVisibilityInspector, SplitRulesInspector } from './RegionVisibilityInspector'
import { TemplatePreviewFixtures, type PreviewFixtureKind } from './TemplatePreviewFixtures'

export interface DisplayTemplateEditorProps {
  isOpen: boolean
  onClose: () => void
  /** Optional template id to open initially. */
  initialTemplateId?: string | null
}

/**
 * Visual display template editor with live compositor preview.
 * Core Free — no paid capability gates. Live output updates only on Save.
 */
export function DisplayTemplateEditor({
  isOpen,
  onClose,
  initialTemplateId = null
}: DisplayTemplateEditorProps): React.JSX.Element | null {
  if (!isOpen) return null
  return (
    <DisplayTemplateEditorSession
      key={initialTemplateId ?? 'default'}
      onClose={onClose}
      initialTemplateId={initialTemplateId}
    />
  )
}

interface SessionProps {
  onClose: () => void
  initialTemplateId: string | null
}

function DisplayTemplateEditorSession({
  onClose,
  initialTemplateId
}: SessionProps): React.JSX.Element {
  const library = useDisplayTemplates()
  const [activeId, setActiveId] = useState<string | null>(
    () => initialTemplateId ?? library.templates[0]?.id ?? null
  )
  const [message, setMessage] = useState<string | null>(null)
  const [fixture, setFixture] = useState<PreviewFixtureKind>('scripture')
  const [importJson, setImportJson] = useState('')
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [primaryId, setPrimaryId] = useState<string | null>(null)
  const [deleteTargetId, setDeleteTargetId] = useState<string | null>(null)
  const [replacementId, setReplacementId] = useState<string>('')
  const [previewAspect, setPreviewAspect] = useState<DisplayAspectTarget>({ family: '16:9' })
  const [editorTab, setEditorTab] = useState<'canvas' | 'style' | 'outputs'>('canvas')
  const [transferDialogOpen, setTransferDialogOpen] = useState(false)
  const [transferMode, setTransferMode] = useState<'export' | 'import'>('import')
  const selectionRef = useRef<ReturnType<typeof useCanvasElementSelection> | null>(null)
  const gestureCancelRef = useRef<(() => void) | null>(null)

  const seedTemplate = useMemo(() => {
    const id = activeId ?? initialTemplateId ?? library.templates[0]?.id
    return library.templates.find((template) => template.id === id) ?? library.templates[0]!
  }, [activeId, initialTemplateId, library.templates])

  const history = useDisplayTemplateEditorHistory(seedTemplate)
  const working = history.template
  const readOnly = working.isBuiltIn

  const baseTarget = useMemo(() => baseAspectTarget(working), [working])
  const editingBase = useMemo(() => {
    if (previewAspect.family !== 'custom' && baseTarget.family === previewAspect.family) {
      return true
    }
    if (previewAspect.family === 'custom' && baseTarget.family === 'custom') {
      const a = targetDimensions(previewAspect)
      const b = targetDimensions(baseTarget)
      return a.width === b.width && a.height === b.height
    }
    return false
  }, [baseTarget, previewAspect])

  const activeVariant = useMemo(
    () => (editingBase ? undefined : findVariantForTarget(working, previewAspect)),
    [editingBase, previewAspect, working]
  )

  const viewTemplate = useMemo(() => {
    if (editingBase) {
      const copy = materializeVariant(working, null)
      return copy
    }
    if (activeVariant) {
      return materializeVariant(working, activeVariant)
    }
    // No variant yet — show base regions stretched to the preview aspect dims for editing.
    const dims = targetDimensions(previewAspect)
    const copy = materializeVariant(working, null)
    return { ...copy, referenceWidth: dims.width, referenceHeight: dims.height }
  }, [activeVariant, editingBase, previewAspect, working])

  const variantFamilies = useMemo(() => {
    const set = new Set<string>()
    for (const variant of working.variants ?? []) {
      set.add(variant.target.family)
    }
    set.add(baseTarget.family)
    return set
  }, [baseTarget.family, working.variants])

  const primaryRegion =
    primaryId !== null
      ? (viewTemplate.regions.find((region) => region.id === primaryId) ?? null)
      : null

  const overrideKeys = useMemo(() => {
    if (!primaryId || editingBase || !activeVariant) return []
    const baseRegion = working.regions.find((region) => region.id === primaryId)
    const override = activeVariant.regionOverrides?.find((entry) => entry.id === primaryId)
    if (!baseRegion) return []
    return overriddenRegionKeys(baseRegion, override)
  }, [activeVariant, editingBase, primaryId, working.regions])

  const missingFonts = useMemo(() => findMissingFonts(working), [working])
  const geometryErrors = useMemo(() => {
    const errors: string[] = []
    for (const region of working.regions) {
      const result = validateRegionGeometry(region)
      if (!result.ok) errors.push(`${region.id}: ${result.errors.join('; ')}`)
    }
    return errors
  }, [working.regions])

  const openTemplate = useCallback(
    (templateId: string): void => {
      if (history.isDirty) {
        const discard = window.confirm(
          'You have unsaved changes. Discard them and switch templates?'
        )
        if (!discard) return
      }
      const template = library.templates.find((candidate) => candidate.id === templateId)
      if (!template) return
      setActiveId(templateId)
      history.reset(template)
      setSelectedIds([])
      setPrimaryId(null)
      setMessage(null)
      setPreviewAspect(baseAspectTarget(template))
    },
    [history, library.templates]
  )

  const commitTransforms = useCallback(
    (transforms: ReadonlyMap<string, Transform>): void => {
      if (readOnly) {
        setMessage('Duplicate a built-in before editing')
        return
      }
      if (transforms.size === 0) return

      if (editingBase) {
        const commands = Array.from(transforms.entries()).map(([regionId, transform]) => ({
          type: 'patchRegion' as const,
          regionId,
          fields: transformToRegionPatch(transform)
        }))
        if (commands.length === 1) history.dispatch(commands[0]!)
        else history.dispatch({ type: 'compound', commands })
        return
      }

      let variantId = findVariantForTarget(working, previewAspect)?.id
      const prelude: Parameters<typeof history.dispatch>[0][] = []
      if (!variantId) {
        const ensured = ensureVariantForTarget(
          working,
          previewAspect,
          `variant:${previewAspect.family}:${Date.now()}`
        )
        variantId = ensured.variantId
        const variant = ensured.template.variants?.find((entry) => entry.id === variantId)
        if (variant) prelude.push({ type: 'upsertVariant', variant })
      }

      const patches = Array.from(transforms.entries()).map(([regionId, transform]) => ({
        type: 'patchVariantRegion' as const,
        variantId: variantId!,
        regionId,
        fields: transformToRegionPatch(transform)
      }))
      const commands = [...prelude, ...patches]
      if (commands.length === 1) history.dispatch(commands[0]!)
      else history.dispatch({ type: 'compound', commands })
    },
    [editingBase, history, previewAspect, readOnly, working]
  )

  const patchRegion = useCallback(
    (regionId: string, fields: Partial<Omit<DisplayTemplateRegion, 'id'>>): void => {
      if (readOnly) {
        setMessage('Duplicate a built-in before editing')
        return
      }
      if (editingBase) {
        history.dispatch({ type: 'patchRegion', regionId, fields })
        return
      }
      let variantId = findVariantForTarget(working, previewAspect)?.id
      if (!variantId) {
        const ensured = ensureVariantForTarget(
          working,
          previewAspect,
          `variant:${previewAspect.family}:${Date.now()}`
        )
        variantId = ensured.variantId
        const variant = ensured.template.variants?.find((entry) => entry.id === variantId)
        if (!variant) return
        history.dispatch({
          type: 'compound',
          commands: [
            { type: 'upsertVariant', variant },
            { type: 'patchVariantRegion', variantId, regionId, fields }
          ]
        })
        return
      }
      history.dispatch({ type: 'patchVariantRegion', variantId, regionId, fields })
    },
    [editingBase, history, previewAspect, readOnly, working]
  )

  const handleSave = useCallback(async (): Promise<void> => {
    if (readOnly) {
      setMessage('Duplicate a built-in before editing')
      return
    }
    if (geometryErrors.length > 0) {
      setMessage(`Cannot save: ${geometryErrors[0]}`)
      return
    }
    try {
      await library.saveTemplate(working)
      history.saveRevision()
      setMessage(`Saved “${working.name}”`)
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Save failed')
    }
  }, [geometryErrors, history, library, readOnly, working])

  const handleClose = useCallback((): void => {
    if (history.isDirty) {
      const discard = window.confirm('You have unsaved changes. Close without saving?')
      if (!discard) return
    }
    onClose()
  }, [history.isDirty, onClose])

  const reorderRelative = useCallback(
    (regionId: string, delta: number): void => {
      if (readOnly) return
      const ordered = [...working.regions].sort((a, b) => a.zIndex - b.zIndex)
      const index = ordered.findIndex((region) => region.id === regionId)
      if (index < 0) return
      const swapIndex = index + delta
      if (swapIndex < 0 || swapIndex >= ordered.length) return
      const a = ordered[index]!
      const b = ordered[swapIndex]!
      history.dispatch({
        type: 'compound',
        commands: [
          { type: 'patchRegion', regionId: a.id, fields: { zIndex: b.zIndex } },
          { type: 'patchRegion', regionId: b.id, fields: { zIndex: a.zIndex } }
        ]
      })
    },
    [history, readOnly, working.regions]
  )

  const keyboardHandlers = useMemo<KeyboardScopeHandlers>(
    () => ({
      'Ctrl+Z': () => {
        history.undo()
        return true
      },
      'Ctrl+Shift+Z': () => {
        history.redo()
        return true
      },
      'Ctrl+Y': () => {
        history.redo()
        return true
      },
      'Ctrl+S': () => {
        void handleSave()
        return true
      },
      Escape: () => {
        if (selectionRef.current && selectionRef.current.selectedCount > 0) {
          selectionRef.current.clear()
          return true
        }
        gestureCancelRef.current?.()
        return true
      },
      'Ctrl+H': (event) => {
        if (isTextEntryTarget(event.target)) return false
        if (!primaryId) return false
        const region = working.regions.find((candidate) => candidate.id === primaryId)
        if (!region) return false
        patchRegion(primaryId, { visible: !region.visible })
        return true
      },
      ']': (event) => {
        if (isTextEntryTarget(event.target)) return false
        if (!primaryId) return false
        reorderRelative(primaryId, 1)
        return true
      },
      '[': (event) => {
        if (isTextEntryTarget(event.target)) return false
        if (!primaryId) return false
        reorderRelative(primaryId, -1)
        return true
      }
    }),
    [handleSave, history, patchRegion, primaryId, reorderRelative, working.regions]
  )
  const editorScope = useKeyboardScope('display-template-editor', keyboardHandlers)

  return (
    <Dialog
      isOpen
      onClose={handleClose}
      title="Display Template Editor"
      size="xl"
      align="top"
      footer={null}
      contentProps={{
        ...editorScope,
        className: 'max-w-[92vw] w-[1240px]',
        'data-testid': 'display-template-editor',
        'data-capability-gate': 'none',
        onOpenAutoFocus: (event) => {
          event.preventDefault()
          const root = event.currentTarget as HTMLElement
          root.focus()
        }
      }}
    >
      <div className="flex max-h-[82vh] flex-col gap-sm outline-none">
        <div className="flex flex-wrap items-center justify-between gap-xs">
          <div className="flex items-center gap-sm">
            <span className="text-[9px] text-text-secondary">Core Free</span>
            <div data-testid="display-template-editor-tabs">
              <Tabs
                variant="underline"
                activeId={editorTab}
                onChange={(id) => setEditorTab(id as 'canvas' | 'style' | 'outputs')}
                items={[
                  { id: 'canvas', label: 'Canvas & Layout' },
                  { id: 'style', label: 'Style & Typography' },
                  { id: 'outputs', label: 'Output Assignment' }
                ]}
              />
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2xs">
            <Dropdown
              align="right"
              trigger={
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="h-7 text-[10px] gap-1"
                  data-testid="template-actions-menu"
                >
                  <span>Import / Export</span>
                  <CaretDown size={10} />
                </Button>
              }
              items={[
                {
                  id: 'export-json',
                  label: 'Export JSON…',
                  onClick: () => {
                    const json = history.isDirty
                      ? exportDisplayTemplateJson(working)
                      : (library.exportJson(working.id) ?? exportDisplayTemplateJson(working))
                    setImportJson(json)
                    setTransferMode('export')
                    setTransferDialogOpen(true)
                  }
                },
                {
                  id: 'import-json',
                  label: 'Import JSON…',
                  onClick: () => {
                    setTransferMode('import')
                    setTransferDialogOpen(true)
                  }
                }
              ]}
            />
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="h-7 text-[10px]"
              data-testid="template-undo"
              disabled={!history.canUndo}
              onClick={() => history.undo()}
            >
              Undo
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="h-7 text-[10px]"
              data-testid="template-redo"
              disabled={!history.canRedo}
              onClick={() => history.redo()}
            >
              Redo
            </Button>
            <Button
              type="button"
              size="sm"
              className="h-7 text-[10px]"
              data-testid="template-save"
              data-capability-gate="none"
              disabled={readOnly || !history.isDirty}
              onClick={() => void handleSave()}
            >
              Save
            </Button>
            {history.isDirty ? (
              <span data-testid="template-dirty" className="text-[9px] text-warning">
                Unsaved
              </span>
            ) : null}
          </div>
        </div>

        {message ? (
          <p
            className="text-[10px] text-text-secondary"
            role="status"
            data-testid="template-message"
          >
            {message}
          </p>
        ) : null}
        {readOnly ? (
          <p
            className="text-[10px] text-warning"
            data-testid="builtin-readonly-banner"
            role="status"
          >
            Built-in templates are read-only. Duplicate before editing.
          </p>
        ) : null}
        {missingFonts.length > 0 ? (
          <p className="text-[10px] text-warning" data-testid="missing-font-warning" role="status">
            Missing or unknown fonts: {missingFonts.join(', ')}
          </p>
        ) : null}
        {geometryErrors.length > 0 ? (
          <p
            className="text-[10px] text-danger"
            data-testid="invalid-geometry-warning"
            role="status"
          >
            {geometryErrors[0]}
          </p>
        ) : null}

        <div
          className={
            editorTab === 'canvas'
              ? 'grid min-h-0 flex-1 grid-cols-[200px_minmax(0,1fr)_240px] gap-sm overflow-hidden'
              : 'hidden'
          }
        >
          {/* Library */}
          <aside
            className="flex min-h-0 flex-col gap-2xs overflow-y-auto rounded border border-border-subtle p-2xs"
            data-testid="template-library"
          >
            <div className="flex flex-wrap gap-2xs">
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="h-6 text-[9px]"
                data-testid="template-create"
                data-capability-gate="none"
                onClick={() => {
                  void library.createBlank().then((created) => {
                    setActiveId(created.id)
                    history.reset(created)
                    setMessage(`Created “${created.name}”`)
                  })
                }}
              >
                New
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="h-6 text-[9px]"
                data-testid="template-duplicate"
                data-capability-gate="none"
                disabled={!activeId}
                onClick={() => {
                  if (!activeId) return
                  void library.duplicate(activeId).then((copy) => {
                    if (!copy) return
                    setActiveId(copy.id)
                    history.reset(copy)
                    setMessage(`Duplicated “${copy.name}”`)
                  })
                }}
              >
                Duplicate
              </Button>
            </div>
            <ul className="flex flex-col gap-3xs text-[10px]">
              {library.templates.map((template) => (
                <li key={template.id}>
                  {/* eslint-disable-next-line no-restricted-syntax -- vrs-103: compact library list hit target */}
                  <button
                    type="button"
                    data-testid={`template-list-${template.id}`}
                    data-builtin={template.isBuiltIn ? 'true' : 'false'}
                    className={`w-full rounded px-1 py-0.5 text-left hover:bg-background-secondary ${
                      template.id === working.id ? 'bg-action-primary/15 font-semibold' : ''
                    }`}
                    onClick={() => openTemplate(template.id)}
                  >
                    {template.name}
                    {template.isBuiltIn ? ' · built-in' : ''}
                  </button>
                </li>
              ))}
            </ul>
            <div className="mt-2xs flex flex-col gap-2xs border-t border-border-subtle pt-2xs">
              <Input
                value={working.name}
                disabled={readOnly}
                data-testid="template-rename"
                aria-label="Template name"
                className="h-7 text-[11px]"
                onChange={(event) => {
                  if (readOnly) return
                  history.dispatch({
                    type: 'patchMeta',
                    fields: { name: event.target.value }
                  })
                }}
              />
              <label className="flex flex-col gap-3xs text-[9px] uppercase text-text-muted">
                Aspect policy
                {/* eslint-disable-next-line no-restricted-syntax -- vrs-103: compact policy select */}
                <select
                  data-testid="template-aspect-policy"
                  disabled={readOnly}
                  className="h-7 rounded border border-border bg-background-elevated px-1 text-[11px] text-text-primary"
                  value={working.aspectPolicy}
                  onChange={(event) => {
                    if (readOnly) return
                    history.dispatch({
                      type: 'patchMeta',
                      fields: {
                        aspectPolicy: event.target.value as typeof working.aspectPolicy
                      }
                    })
                  }}
                >
                  <option value="scale">scale</option>
                  <option value="letterbox">letterbox</option>
                  <option value="crop">crop</option>
                  <option value="variant-required">variant-required</option>
                </select>
              </label>
              <div
                data-testid="template-safe-area"
                className="grid grid-cols-2 gap-xs text-[9px] text-text-muted"
              >
                {(['top', 'right', 'bottom', 'left'] as const).map((edge) => (
                  <label key={edge} className="flex flex-col gap-3xs uppercase">
                    <span className="flex items-center justify-between">
                      <span>Safe {edge}</span>
                      <span className="tabular-nums text-text-secondary">
                        {working.safeArea[edge]}%
                      </span>
                    </span>
                    <Input
                      type="range"
                      min={0}
                      max={40}
                      step={1}
                      className="h-5 w-full accent-action-primary cursor-pointer border-0 bg-transparent p-0 shadow-none"
                      data-testid={`safe-area-${edge}`}
                      disabled={readOnly}
                      value={working.safeArea[edge]}
                      onChange={(event) => {
                        if (readOnly) return
                        const value = Math.max(0, Number(event.target.value) || 0)
                        history.dispatch({
                          type: 'patchMeta',
                          fields: {
                            safeArea: { ...working.safeArea, [edge]: value }
                          }
                        })
                      }}
                    />
                  </label>
                ))}
              </div>
              {!working.isBuiltIn ? (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="h-6 text-[9px] text-danger"
                  data-testid="template-delete"
                  data-capability-gate="none"
                  onClick={() => {
                    setDeleteTargetId(working.id)
                    const fallback =
                      library.templates.find(
                        (template) => template.id !== working.id && template.isBuiltIn
                      )?.id ??
                      library.templates.find((template) => template.id !== working.id)?.id ??
                      ''
                    setReplacementId(fallback)
                  }}
                >
                  Delete…
                </Button>
              ) : null}
            </div>
          </aside>

          {/* Canvas + preview */}
          <main className="flex min-h-0 flex-col gap-sm overflow-y-auto">
            <AspectSwitcher
              active={previewAspect}
              onChange={setPreviewAspect}
              variantFamilies={variantFamilies}
            />
            {!editingBase ? (
              <p
                className="text-[9px] text-text-secondary"
                data-testid="aspect-edit-mode"
                role="status"
              >
                Editing {previewAspect.family} variant
                {activeVariant ? '' : ' (will create sparse overrides on first change)'}. Base
                property changes still flow into non-overridden fields.
              </p>
            ) : (
              <p className="text-[9px] text-text-muted" data-testid="aspect-edit-mode">
                Editing base template ({baseTarget.family})
              </p>
            )}
            <DisplayRegionCanvas
              template={viewTemplate}
              onCommitTransforms={commitTransforms}
              onChangePadding={(regionId, padding) => patchRegion(regionId, { padding })}
              onChangeAlign={(regionId, patch) => patchRegion(regionId, patch)}
              selectionRef={selectionRef}
              gestureCancelRef={gestureCancelRef}
              onSelectionChange={(ids, primary) => {
                setSelectedIds(ids)
                setPrimaryId(primary)
              }}
              readOnly={readOnly}
            />
          </main>

          {/* Layout & Layer Inspectors */}
          <aside className="flex min-h-0 flex-col gap-sm overflow-y-auto">
            {overrideKeys.length > 0 ? (
              <div
                data-testid="region-override-indicators"
                className="rounded border border-action-primary/30 bg-action-primary/5 p-2xs"
              >
                <div className="mb-3xs text-[10px] font-bold uppercase text-text-secondary">
                  Variant overrides
                </div>
                <ul className="flex flex-wrap gap-3xs">
                  {overrideKeys.map((key) => (
                    <li key={key}>
                      <span
                        data-testid={`override-badge-${key}`}
                        className="rounded bg-action-primary/20 px-1 py-0.5 text-[9px] text-text-primary"
                      >
                        {key}
                      </span>
                    </li>
                  ))}
                </ul>
                {!readOnly && activeVariant && primaryId ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="mt-2xs h-6 text-[9px]"
                    data-testid="clear-region-overrides"
                    onClick={() => {
                      history.dispatch({
                        type: 'clearVariantRegionOverride',
                        variantId: activeVariant.id,
                        regionId: primaryId
                      })
                    }}
                  >
                    Clear overrides (re-inherit)
                  </Button>
                ) : null}
              </div>
            ) : !editingBase && primaryId ? (
              <p className="text-[9px] text-text-muted" data-testid="region-override-indicators">
                Region inherits all properties from base
              </p>
            ) : null}
            <RegionVisibilityInspector
              region={primaryRegion}
              disabled={readOnly}
              onChangeVisible={(visible) => {
                if (!primaryId) return
                patchRegion(primaryId, { visible })
              }}
              onChangeZIndex={(zIndex) => {
                if (!primaryId) return
                patchRegion(primaryId, { zIndex })
              }}
              onChangeRole={(role: DisplayTemplateRegionRole) => {
                if (!primaryId) return
                patchRegion(primaryId, { role })
              }}
              onBringForward={primaryId ? () => reorderRelative(primaryId, 1) : undefined}
              onSendBackward={primaryId ? () => reorderRelative(primaryId, -1) : undefined}
            />
            <SplitRulesInspector
              splitRules={working.splitRules}
              disabled={readOnly}
              onChange={(splitRules) =>
                history.dispatch({ type: 'patchMeta', fields: { splitRules } })
              }
            />
            <div
              data-testid="region-layers-list"
              className="rounded border border-border-subtle p-2xs"
            >
              <div className="mb-2xs text-[10px] font-bold uppercase text-text-secondary">
                Layers
              </div>
              <ul className="flex flex-col gap-3xs text-[10px]">
                {[...working.regions]
                  .sort((a, b) => b.zIndex - a.zIndex)
                  .map((region) => (
                    <li key={region.id}>
                      {/* eslint-disable-next-line no-restricted-syntax -- vrs-103: compact layer list hit target */}
                      <button
                        type="button"
                        data-testid={`layer-${region.id}`}
                        className={`w-full rounded px-1 py-0.5 text-left ${
                          selectedIds.includes(region.id) ? 'bg-action-primary/15' : ''
                        }`}
                        onClick={() => selectionRef.current?.select(region.id)}
                      >
                        {region.role}
                        {!region.visible ? ' (hidden)' : ''}
                      </button>
                    </li>
                  ))}
              </ul>
              {!readOnly ? (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="mt-2xs h-6 text-[9px]"
                  data-testid="add-custom-region"
                  data-capability-gate="none"
                  onClick={() => {
                    const region: DisplayTemplateRegion = {
                      id: stableUuid(`display-region:custom:${Date.now()}`),
                      role: 'custom',
                      x: 10,
                      y: 10,
                      w: 30,
                      h: 20,
                      padding: { top: 0, right: 0, bottom: 0, left: 0 },
                      horizontalAlign: 'center',
                      verticalAlign: 'center',
                      visible: true,
                      zIndex: working.regions.length + 1,
                      textStyle: { color: '#ffffff' },
                      boxStyle: {},
                      sizeMode: 'fixed',
                      preferredSizePt: 24,
                      minSizePt: 12,
                      fitPriority: 'balanced'
                    }
                    history.dispatch({ type: 'upsertRegion', region })
                  }}
                >
                  Add custom region
                </Button>
              ) : null}
            </div>
          </aside>
        </div>
        {editorTab === 'style' ? (
          <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)_320px] gap-md overflow-hidden">
            <div className="flex min-h-0 flex-col gap-sm overflow-y-auto">
              <div className="flex flex-wrap items-center gap-2xs">
                <span className="text-[9px] uppercase text-text-muted">Preview fixture</span>
                {(['scripture', 'song', 'caption', 'presentation'] as const).map((kind) => (
                  <Button
                    key={kind}
                    type="button"
                    size="sm"
                    variant="ghost"
                    className={`h-6 text-[9px] ${
                      fixture === kind ? 'bg-action-primary/15 text-action-primary' : ''
                    }`}
                    data-testid={`preview-fixture-${kind}`}
                    aria-pressed={fixture === kind}
                    onClick={() => setFixture(kind)}
                  >
                    {kind}
                  </Button>
                ))}
              </div>
              <TemplatePreviewFixtures template={viewTemplate} fixture={fixture} />
            </div>
            <aside className="flex min-h-0 flex-col gap-sm overflow-y-auto">
              <div className="flex flex-wrap items-center gap-2xs">
                <span className="text-[9px] uppercase text-text-muted">Region</span>
                {working.regions.map((region) => (
                  <Button
                    key={region.id}
                    type="button"
                    size="sm"
                    variant="ghost"
                    className={`h-6 text-[9px] ${
                      primaryId === region.id ? 'bg-action-primary/15 text-action-primary' : ''
                    }`}
                    onClick={() => {
                      selectionRef.current?.select(region.id)
                      setSelectedIds([region.id])
                      setPrimaryId(region.id)
                    }}
                  >
                    {region.role}
                  </Button>
                ))}
              </div>
              <RegionFitInspector
                region={primaryRegion}
                disabled={readOnly}
                onChange={(patch) => {
                  if (!primaryId) return
                  patchRegion(primaryId, patch)
                }}
              />
              <TextBoxInspector
                boxStyle={primaryRegion?.boxStyle}
                textStyle={primaryRegion?.textStyle}
                disabled={readOnly || !primaryRegion}
                onChange={(patch) => {
                  if (!primaryId) return
                  patchRegion(primaryId, {
                    ...(patch.boxStyle ? { boxStyle: patch.boxStyle } : {}),
                    ...(patch.textStyle ? { textStyle: patch.textStyle } : {})
                  })
                }}
              />
            </aside>
          </div>
        ) : editorTab === 'outputs' ? (
          <div className="flex min-h-0 flex-1 flex-col gap-sm overflow-y-auto">
            <MultiOutputPreview
              template={working}
              assignments={library.assignments}
              fixture={fixture}
              authorityPageCount={1}
              fitsAtMinimum={{ stage: false, stream: false }}
              outputs={[
                { outputId: 'audience', width: 1920, height: 1080 },
                { outputId: 'stage', width: 1920, height: 1200 },
                { outputId: 'stream', width: 1080, height: 1920 }
              ]}
            />
            <section className="flex flex-col gap-2xs border-t border-border-subtle pt-sm">
              <div className="flex flex-wrap items-center justify-between gap-2xs">
                <h3 className="text-[10px] font-bold uppercase text-text-secondary">
                  Content × output assignment
                </h3>
                <label className="flex items-center gap-2xs text-[10px] text-text-secondary">
                  Pagination authority
                  {/* eslint-disable-next-line no-restricted-syntax -- vrs-103: compact authority select */}
                  <select
                    data-testid="pagination-authority-select"
                    className="h-7 rounded border border-border bg-background-elevated px-1 text-[10px]"
                    value={resolvePaginationAuthority(library.assignments)}
                    onChange={(event) => {
                      void library.setPaginationAuthorityOutput(
                        event.target.value as 'audience' | 'stage' | 'stream'
                      )
                    }}
                    aria-label="Pagination authority output"
                  >
                    <option value="audience">Audience</option>
                    <option value="stage">Stage</option>
                    <option value="stream">Stream</option>
                  </select>
                </label>
              </div>
              <AssignmentMatrix
                templates={library.templates}
                assignments={library.assignments}
                onSetDefault={(contentType, templateId) => {
                  void library.setDefaultAssignment(contentType, templateId)
                }}
                onSetOverride={(contentType, outputId, templateId) => {
                  void library.setOutputOverride(contentType, outputId, templateId)
                }}
              />
            </section>
          </div>
        ) : null}

        {deleteTargetId ? (
          <div
            data-testid="template-delete-dialog"
            className="rounded border border-danger/40 bg-background p-sm flex flex-col gap-2xs"
          >
            <p className="text-[11px] text-text-primary">
              Delete this template? Choose a replacement for any assignments that still point at it.
            </p>
            {/* eslint-disable-next-line no-restricted-syntax -- vrs-103: compact delete-replacement select */}
            <select
              data-testid="template-delete-replacement"
              className="h-7 rounded border border-border bg-background-elevated px-1 text-[11px]"
              value={replacementId}
              onChange={(event) => setReplacementId(event.target.value)}
            >
              {library.templates
                .filter((template) => template.id !== deleteTargetId)
                .map((template) => (
                  <option key={template.id} value={template.id}>
                    {template.name}
                  </option>
                ))}
            </select>
            <div className="flex gap-2xs">
              <Button
                type="button"
                size="sm"
                className="h-7 text-[10px]"
                data-testid="template-delete-confirm"
                disabled={!replacementId}
                onClick={() => {
                  void library
                    .deleteWithReplacement(deleteTargetId, replacementId)
                    .then(() => {
                      setDeleteTargetId(null)
                      const next =
                        library.templates.find((template) => template.id === replacementId) ??
                        library.templates[0]
                      if (next) {
                        setActiveId(next.id)
                        history.reset(next)
                      }
                      setMessage('Template deleted')
                    })
                    .catch((error: unknown) => {
                      setMessage(error instanceof Error ? error.message : 'Delete failed')
                    })
                }}
              >
                Delete
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="h-7 text-[10px]"
                onClick={() => setDeleteTargetId(null)}
              >
                Cancel
              </Button>
            </div>
          </div>
        ) : null}
      </div>

      <Modal
        isOpen={transferDialogOpen}
        onClose={() => setTransferDialogOpen(false)}
        title={transferMode === 'export' ? 'Export Template JSON' : 'Import Template JSON'}
        size="md"
        footer={
          <>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setTransferDialogOpen(false)}
            >
              Close
            </Button>
            {transferMode === 'import' ? (
              <Button
                type="button"
                variant="primary"
                size="sm"
                data-testid="template-import"
                data-capability-gate="none"
                onClick={() => {
                  void library
                    .importJson(importJson)
                    .then((imported) => {
                      setActiveId(imported.id)
                      history.reset(imported)
                      setMessage(`Imported “${imported.name}”`)
                      setTransferDialogOpen(false)
                    })
                    .catch((error: unknown) => {
                      setMessage(error instanceof Error ? error.message : 'Import failed')
                    })
                }}
              >
                Import
              </Button>
            ) : null}
          </>
        }
      >
        <div className="flex flex-col gap-xs">
          {/* eslint-disable-next-line no-restricted-syntax -- JSON transfer textarea */}
          <textarea
            data-testid="template-import-json"
            className="h-48 w-full rounded border border-border bg-background-elevated p-xs font-mono text-[11px]"
            value={importJson}
            onChange={(event) => setImportJson(event.target.value)}
            aria-label="Template JSON"
          />
        </div>
      </Modal>
    </Dialog>
  )
}
