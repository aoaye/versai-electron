import React from 'react'
import { Dialog } from '../../ui'
import type { ServiceTemplate } from '../../../../../shared/types'

export interface ApplyTemplateDialogProps {
  isOpen: boolean
  onClose: () => void
  templates: ServiceTemplate[]
  onSelectTemplate: (id: string) => void
}

export const ApplyTemplateDialog: React.FC<ApplyTemplateDialogProps> = ({
  isOpen,
  onClose,
  templates,
  onSelectTemplate
}) => {
  return (
    <Dialog isOpen={isOpen} onClose={onClose} title="Apply Worship Service Template" size="lg">
      <div className="flex flex-col gap-sm py-xs">
        <p className="text-xs text-text-secondary leading-relaxed">
          Select a layout to apply. <strong>Warning:</strong> This will replace all current items in
          the service timeline.
        </p>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-sm mt-xs max-h-[350px] overflow-y-auto pr-xs">
          {templates.map((t) => (
            <div
              key={t.id}
              onClick={() => {
                const confirmReplace = window.confirm(
                  `Are you sure you want to load the template "${t.name}"? This will clear your current timeline.`
                )
                if (confirmReplace) {
                  onSelectTemplate(t.id)
                }
              }}
              className="p-md border border-border-subtle hover:border-border-strong hover:bg-background-secondary/50 rounded-xl cursor-pointer transition-all duration-fast flex flex-col gap-3xs group"
            >
              <span className="text-xs font-bold text-text-primary group-hover:text-action-primary transition-colors duration-fast">
                {t.name}
              </span>
              <span className="text-[10px] text-text-muted leading-relaxed">{t.description}</span>
              <span className="text-[9px] text-action-primary/85 font-mono mt-xs font-bold">
                {t.items.length} items
              </span>
            </div>
          ))}
        </div>
      </div>
    </Dialog>
  )
}
