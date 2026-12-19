import { TextEntryDialog, type TextEntryRequest } from '@/components/ui/TextEntryDialog'
import { useMemo, useState } from 'react'
import {
  exportDesignResources,
  importDesignResources,
  stableUuid,
  type DeckCommand,
  type DeckTheme,
  type NamedStyle,
  type NativeDeckDocument,
  type NativeSlideLayout
} from '../../../../shared/slideDocuments'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'

export interface DesignResourcesPanelProps {
  document: NativeDeckDocument
  onDispatch: (command: DeckCommand) => void
  onApplyLayout: (layoutId: string) => void
}

/**
 * Compact Core Free theme / named-style / layout create-edit-delete + import-export.
 * Operator entry for VRS-158 — not a full library surface.
 */
export function DesignResourcesPanel({
  document,
  onDispatch,
  onApplyLayout
}: DesignResourcesPanelProps): React.JSX.Element {
  const [textEntry, setTextEntry] = useState<TextEntryRequest | null>(null)
  const [styleName, setStyleName] = useState('Custom Text')
  const [styleColor, setStyleColor] = useState('#ffffff')
  const [themeName, setThemeName] = useState('Custom Theme')
  const [layoutName, setLayoutName] = useState('Custom Layout')
  const [importJson, setImportJson] = useState('')
  const [message, setMessage] = useState<string | null>(null)

  const styles = useMemo(() => document.namedStyles ?? [], [document.namedStyles])
  const themes = document.themes ?? []
  const layouts = document.layouts ?? []

  const colorStyles = useMemo(() => styles.filter((style) => style.kind === 'color'), [styles])
  const textStyles = useMemo(() => styles.filter((style) => style.kind === 'text'), [styles])

  const createTextStyle = (): void => {
    const style: NamedStyle = {
      id: stableUuid(`style:${Date.now()}`),
      name: styleName.trim() || 'Custom Text',
      revision: 1,
      kind: 'text',
      textStyle: { color: styleColor, fontSize: 32 }
    }
    onDispatch({ type: 'upsertNamedStyle', style })
    setMessage(`Created style “${style.name}”`)
  }

  const createTheme = (): void => {
    const white = colorStyles.find((style) => style.color === '#ffffff')
    const theme: DeckTheme = {
      id: stableUuid(`theme:${Date.now()}`),
      name: themeName.trim() || 'Custom Theme',
      revision: 1,
      styleIds: styles.map((style) => style.id),
      ...(colorStyles[0] ? { defaultBackgroundColorStyleId: colorStyles[0].id } : {}),
      ...(white ? { defaultTextColorStyleId: white.id } : {})
    }
    onDispatch({ type: 'upsertTheme', theme })
    setMessage(`Created theme “${theme.name}”`)
  }

  const createLayout = (): void => {
    const titleId = stableUuid(`layout-el:title:${Date.now()}`)
    const bodyId = stableUuid(`layout-el:body:${Date.now()}`)
    const titleStyleId = textStyles[0]?.id
    const bodyStyleId = textStyles[1]?.id ?? textStyles[0]?.id
    const layout: NativeSlideLayout = {
      id: stableUuid(`layout:${Date.now()}`),
      name: layoutName.trim() || 'Custom Layout',
      revision: 1,
      background: { kind: 'color', color: '#000000' },
      elements: [
        {
          kind: 'richText',
          id: titleId,
          transform: { x: 8, y: 12, w: 84, h: 18 },
          zIndex: 1,
          ...(titleStyleId ? { textStyleId: titleStyleId } : {}),
          content: {
            blocks: [{ type: 'paragraph', align: 'center', spans: [{ text: 'Title' }] }]
          }
        },
        {
          kind: 'richText',
          id: bodyId,
          transform: { x: 8, y: 36, w: 84, h: 48 },
          zIndex: 2,
          ...(bodyStyleId ? { textStyleId: bodyStyleId } : {}),
          content: {
            blocks: [{ type: 'paragraph', align: 'center', spans: [{ text: 'Body' }] }]
          }
        }
      ],
      placeholders: [
        { id: 'ph-title', role: 'title', elementId: titleId, label: 'Title', required: true },
        { id: 'ph-body', role: 'body', elementId: bodyId, label: 'Body' }
      ]
    }
    onDispatch({ type: 'upsertLayout', layout })
    setMessage(`Created layout “${layout.name}”`)
  }

  const renameStyle = (style: NamedStyle, name: string): void => {
    if (style.isBuiltIn) {
      setMessage('Duplicate a built-in before editing')
      return
    }
    onDispatch({
      type: 'upsertNamedStyle',
      style: { ...style, name: name.trim() || style.name, revision: style.revision + 1 }
    })
  }

  const deleteStyle = (style: NamedStyle): void => {
    if (style.isBuiltIn) {
      setMessage('Built-in styles cannot be deleted')
      return
    }
    const replacement = styles.find(
      (candidate) => candidate.id !== style.id && candidate.kind === style.kind
    )
    try {
      onDispatch({
        type: 'deleteNamedStyle',
        styleId: style.id,
        ...(replacement ? { replacementStyleId: replacement.id } : { detach: true })
      })
      setMessage(`Deleted style “${style.name}”`)
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Delete failed')
    }
  }

  const deleteTheme = (theme: DeckTheme): void => {
    if (theme.isBuiltIn) {
      setMessage('Built-in themes cannot be deleted')
      return
    }
    const replacement = themes.find((candidate) => candidate.id !== theme.id)
    onDispatch({
      type: 'deleteTheme',
      themeId: theme.id,
      ...(replacement ? { replacementThemeId: replacement.id } : {})
    })
    setMessage(`Deleted theme “${theme.name}”`)
  }

  const deleteLayout = (layout: NativeSlideLayout): void => {
    if (layout.isBuiltIn) {
      setMessage('Built-in layouts cannot be deleted')
      return
    }
    onDispatch({ type: 'deleteLayout', layoutId: layout.id })
    setMessage(`Deleted layout “${layout.name}”`)
  }

  const handleExport = (): void => {
    const bundle = exportDesignResources(document)
    setImportJson(JSON.stringify(bundle, null, 2))
    setMessage('Exported design resources to the box below (copy to share)')
  }

  const handleImport = (): void => {
    try {
      const bundle = JSON.parse(importJson) as ReturnType<typeof exportDesignResources>
      const result = importDesignResources(document, bundle, { seed: `import:${Date.now()}` })
      onDispatch({
        type: 'replaceDesignResources',
        themes: result.document.themes,
        namedStyles: result.document.namedStyles,
        layouts: result.document.layouts
      })
      setMessage(
        `Imported (${result.report.remappedStyleIds.length} style ids remapped, ${result.report.missingFonts.length} missing fonts)`
      )
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Import failed')
    }
  }

  return (
    <div
      className="flex flex-col gap-sm rounded-md border border-border-subtle bg-background p-sm"
      data-testid="design-resources-panel"
      data-capability-gate="none"
    >
      <div className="flex items-center justify-between gap-xs">
        {textEntry && <TextEntryDialog request={textEntry} onClose={() => setTextEntry(null)} />}
        <h3 className="text-[10px] font-bold uppercase text-text-secondary">Design resources</h3>
        <span className="text-[9px] text-text-secondary">Core Free</span>
      </div>
      {message ? (
        <p className="text-[10px] text-text-secondary" role="status">
          {message}
        </p>
      ) : null}

      <section className="flex flex-col gap-2xs" data-testid="named-styles-manager">
        <label className="text-[10px] font-bold uppercase text-text-secondary">Named styles</label>
        <div className="flex flex-wrap items-center gap-2xs">
          <Input
            value={styleName}
            onChange={(event) => setStyleName(event.target.value)}
            className="h-7 w-36 max-w-full text-xs"
            aria-label="New style name"
          />
          {/* eslint-disable-next-line no-restricted-syntax -- compact colour pick for style create */}
          <input
            type="color"
            value={styleColor}
            onChange={(event) => setStyleColor(event.target.value)}
            className="h-7 w-10 cursor-pointer rounded border border-border bg-transparent p-0"
            aria-label="New style colour"
          />
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="h-7 text-[10px]"
            data-testid="create-named-style"
            data-capability-gate="none"
            onClick={createTextStyle}
          >
            Create text style
          </Button>
        </div>
        <ul className="max-h-24 overflow-y-auto text-[10px] text-text-primary">
          {styles.map((style) => (
            <li key={style.id} className="flex items-center gap-2xs py-3xs">
              <span className="min-w-0 flex-1 truncate">
                {style.name} ({style.kind}
                {style.isBuiltIn ? ', built-in' : ''})
              </span>
              {!style.isBuiltIn ? (
                <>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="h-6 px-1 text-[9px]"
                    data-capability-gate="none"
                    onClick={() => {
                      setTextEntry({
                        title: 'Rename style',
                        label: 'Style name',
                        initialValue: style.name,
                        onSubmit: (name) => renameStyle(style, name)
                      })
                    }}
                  >
                    Edit
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="h-6 px-1 text-[9px]"
                    data-testid={`delete-style-${style.id}`}
                    data-capability-gate="none"
                    onClick={() => deleteStyle(style)}
                  >
                    Delete
                  </Button>
                </>
              ) : null}
            </li>
          ))}
        </ul>
      </section>

      <section className="flex flex-col gap-2xs" data-testid="themes-manager">
        <label className="text-[10px] font-bold uppercase text-text-secondary">Themes</label>
        <div className="flex flex-wrap items-center gap-2xs">
          <Input
            value={themeName}
            onChange={(event) => setThemeName(event.target.value)}
            className="h-7 w-36 max-w-full text-xs"
            aria-label="New theme name"
          />
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="h-7 text-[10px]"
            data-testid="create-theme"
            data-capability-gate="none"
            onClick={createTheme}
          >
            Create theme
          </Button>
        </div>
        <ul className="max-h-20 overflow-y-auto text-[10px]">
          {themes.map((theme) => (
            <li key={theme.id} className="flex items-center gap-2xs py-3xs">
              <span className="min-w-0 flex-1 truncate">
                {theme.name}
                {theme.isBuiltIn ? ' (built-in)' : ''}
              </span>
              {!theme.isBuiltIn ? (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="h-6 px-1 text-[9px]"
                  data-capability-gate="none"
                  onClick={() => deleteTheme(theme)}
                >
                  Delete
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      </section>

      <section className="flex flex-col gap-2xs" data-testid="layouts-manager">
        <label className="text-[10px] font-bold uppercase text-text-secondary">Layouts</label>
        <div className="flex flex-wrap items-center gap-2xs">
          <Input
            value={layoutName}
            onChange={(event) => setLayoutName(event.target.value)}
            className="h-7 w-36 max-w-full text-xs"
            aria-label="New layout name"
          />
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="h-7 text-[10px]"
            data-testid="create-layout"
            data-capability-gate="none"
            onClick={createLayout}
          >
            Create layout
          </Button>
        </div>
        <ul className="max-h-24 overflow-y-auto text-[10px]">
          {layouts.map((layout) => (
            <li key={layout.id} className="flex items-center gap-2xs py-3xs">
              <span className="min-w-0 flex-1 truncate">
                {layout.name}
                {layout.isBuiltIn ? ' (built-in)' : ''}
              </span>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="h-6 px-1 text-[9px]"
                data-testid={`apply-layout-${layout.id}`}
                data-capability-gate="none"
                onClick={() => onApplyLayout(layout.id)}
              >
                Apply…
              </Button>
              {!layout.isBuiltIn ? (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="h-6 px-1 text-[9px]"
                  data-capability-gate="none"
                  onClick={() => deleteLayout(layout)}
                >
                  Delete
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      </section>

      <section className="flex flex-col gap-2xs" data-testid="design-resources-import-export">
        <label className="text-[10px] font-bold uppercase text-text-secondary">
          Import / export
        </label>
        <div className="flex flex-wrap gap-2xs">
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="h-7 text-[10px]"
            data-testid="export-design-resources"
            data-capability-gate="none"
            onClick={handleExport}
          >
            Export
          </Button>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="h-7 text-[10px]"
            data-testid="import-design-resources"
            data-capability-gate="none"
            onClick={handleImport}
          >
            Import
          </Button>
        </div>
        {/* eslint-disable-next-line no-restricted-syntax -- compact JSON transfer box */}
        <textarea
          value={importJson}
          onChange={(event) => setImportJson(event.target.value)}
          className="min-h-16 w-full rounded border border-border bg-background-elevated p-1 font-mono text-[9px] text-text-primary"
          aria-label="Design resources JSON"
          data-testid="design-resources-json"
        />
      </section>
    </div>
  )
}
