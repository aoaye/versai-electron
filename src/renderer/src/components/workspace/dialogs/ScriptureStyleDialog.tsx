import React, { useState } from 'react'
import { Button, Dialog } from '../../ui'
import { useSettingsStore } from '../../../stores'
import { DisplayTemplateEditor } from '../../displayTemplateEditor'
import { BUILTIN_TEMPLATE_IDS } from '../../../../../shared/displayTemplates'

export interface ScriptureStyleDialogProps {
  isOpen: boolean
  onClose: () => void
}

const cardSelected = 'border-action-primary ring-1 ring-action-primary/30'
const cardBase =
  'flex flex-col items-center p-sm rounded-xl border bg-background-secondary/40 hover:bg-background-secondary transition-all cursor-pointer text-left h-auto'

/**
 * Verse-flow settings only. Layout / font / background are owned by DisplayTemplate (VRS-118/119).
 */
export const ScriptureStyleDialog: React.FC<ScriptureStyleDialogProps> = ({ isOpen, onClose }) => {
  const { updateSettings, scriptureVerseLayout } = useSettingsStore()
  const [templateEditorOpen, setTemplateEditorOpen] = useState(false)

  return (
    <>
      <Dialog
        isOpen={isOpen}
        onClose={onClose}
        title="Scripture Style Settings"
        size="lg"
        align="top"
      >
        <div className="flex flex-col gap-lg py-xs">
          <p className="text-xs text-text-muted">
            Output layout, typography, and background are controlled by display templates.
          </p>
          <Button
            type="button"
            size="sm"
            className="h-8 self-start text-xs"
            data-testid="open-display-template-editor-from-scripture"
            data-capability-gate="none"
            onClick={() => setTemplateEditorOpen(true)}
          >
            Open display template editor
          </Button>

          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-text-muted mb-sm">
              Verse Flow Layout
            </h3>
            <div className="grid grid-cols-2 gap-md">
              <Button
                type="button"
                variant="ghost"
                onClick={() => updateSettings({ scriptureVerseLayout: 'per-verse' })}
                className={`${cardBase} ${
                  scriptureVerseLayout === 'per-verse' ? cardSelected : 'border-border-subtle'
                }`}
              >
                <div className="flex gap-2xs mb-xs">
                  <div className="w-8 h-6 bg-black rounded border border-white/10 flex items-center justify-center">
                    <span className="text-[4px] text-white">v1</span>
                  </div>
                  <div className="w-8 h-6 bg-black rounded border border-white/10 flex items-center justify-center">
                    <span className="text-[4px] text-white">v2</span>
                  </div>
                  <div className="w-8 h-6 bg-black rounded border border-white/10 flex items-center justify-center">
                    <span className="text-[4px] text-white">v3</span>
                  </div>
                </div>
                <span className="text-xs font-bold text-text-primary">One Verse per Slide</span>
                <span className="text-[9px] text-text-muted mt-[2px]">
                  Separate slide for each verse
                </span>
              </Button>

              <Button
                type="button"
                variant="ghost"
                onClick={() => updateSettings({ scriptureVerseLayout: 'continuous' })}
                className={`${cardBase} ${
                  scriptureVerseLayout === 'continuous' ? cardSelected : 'border-border-subtle'
                }`}
              >
                <div className="w-12 h-6 bg-black rounded border border-white/10 flex items-center justify-center mb-xs">
                  <span className="text-[4px] text-white text-center max-w-[80%] leading-none text-ellipsis overflow-hidden">
                    [1] Text [2] Text [3] Text
                  </span>
                </div>
                <span className="text-xs font-bold text-text-primary">Continuous Paragraph</span>
                <span className="text-[9px] text-text-muted mt-[2px]">
                  Combine selected verses onto one slide
                </span>
              </Button>
            </div>
          </div>
        </div>
      </Dialog>

      <DisplayTemplateEditor
        isOpen={templateEditorOpen}
        onClose={() => setTemplateEditorOpen(false)}
        initialTemplateId={BUILTIN_TEMPLATE_IDS.scriptureFullscreen}
      />
    </>
  )
}
