import { useDisplayTemplates } from '../../hooks/useDisplayTemplates'
import { useToast } from '../ui'
import { useState } from 'react'
import { Pencil } from '@phosphor-icons/react'
import type { DisplayTemplate } from '@shared/displayTemplates'
import { useSettingsStore } from '../../stores/settingsStore'
import { DisplayTemplateEditor } from '../displayTemplateEditor'
import { Button } from '../ui'

// A small layout diagram keeps the gallery legible without mounting a compositor per card.
function LayoutDiagram({ template }: { template: DisplayTemplate }): React.JSX.Element {
  return (
    <span
      aria-hidden
      className="relative isolate block w-full h-14 overflow-hidden rounded-sm bg-slate-900"
    >
      {template.regions
        .filter((region) => region.visible)
        .map((region) => (
          <span
            key={region.id}
            className="absolute flex items-center justify-center rounded-sm bg-white/10"
            style={{
              left: region.x + '%',
              top: region.y + '%',
              width: region.w + '%',
              height: region.h + '%',
              zIndex: region.zIndex
            }}
          >
            <span
              className="w-2/3 h-[2px] rounded"
              style={{ backgroundColor: region.textStyle.color || '#ffffff' }}
            />
          </span>
        ))}
    </span>
  )
}

export function DisplayTemplateGallery(): React.JSX.Element {
  const { createBlank } = useDisplayTemplates()
  const { toast } = useToast()
  const [busy, setBusy] = useState(false)
  const templates = useSettingsStore((s) => s.displayTemplates)
  const [editing, setEditing] = useState<string | null>(null)

  return (
    <section aria-label="Display templates" className="min-w-0 w-full">
      <div className="flex items-center justify-between flex-wrap gap-xs mb-xs">
        <h3 className="text-xs font-semibold text-text-primary">Display templates</h3>
        <Button
          size="sm"
          disabled={busy}
          onClick={() => {
            setBusy(true)
            void createBlank()
              .then((t) => setEditing(t.id))
              .catch(() => toast('Could not create theme', 'warning'))
              .finally(() => setBusy(false))
          }}
        >
          + New Theme
        </Button>
        <Button
          type="button"
          size="sm"
          className="h-7 px-xs"
          disabled={!templates.length}
          onClick={() => setEditing(templates[0]!.id)}
        >
          <Pencil /> Edit Theme
        </Button>
      </div>
      <div className="grid gap-xs grid-cols-[repeat(auto-fill,minmax(min(100%,8.5rem),1fr))]">
        {templates.map((template) => (
          <Button
            key={template.id}
            type="button"
            variant="ghost"
            wrapLabel
            className="flex-col justify-start gap-1 border border-border-subtle bg-background p-1 text-xs hover:border-action-primary"
            onClick={() => setEditing(template.id)}
          >
            <LayoutDiagram template={template} />
            <span className="w-full leading-snug">{template.name}</span>
          </Button>
        ))}
      </div>
      {editing !== null && (
        <DisplayTemplateEditor
          isOpen
          initialTemplateId={editing}
          onClose={() => setEditing(null)}
        />
      )}
    </section>
  )
}
