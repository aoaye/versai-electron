import React from 'react'
import { Button, Checkbox, Dialog, Label } from '../../ui'
import type { ProjectMetadata } from '../../../../../shared/types'
import { FolderOpen, Plus } from '@phosphor-icons/react'
import { RecentPlans } from '../RecentPlans'

export interface LaunchDialogProps {
  isOpen: boolean
  onClose: () => void
  showDashboardOnStartup: boolean
  onShowDashboardChange: (show: boolean) => void
  recentProjects: ProjectMetadata[]
  onNewPlan: () => void
  onOpenPlan: () => void
  onOpenRecent: (project: ProjectMetadata) => void
}

export const LaunchDialog: React.FC<LaunchDialogProps> = ({
  isOpen,
  onClose,
  showDashboardOnStartup,
  onShowDashboardChange,
  recentProjects,
  onNewPlan,
  onOpenPlan,
  onOpenRecent
}) => {
  return (
    <Dialog
      isOpen={isOpen}
      onClose={onClose}
      title="Welcome to VersAI"
      size="lg"
      overlayClassName="bg-background/95"
      contentProps={{ className: 'max-w-[38rem]' }}
      footer={
        <>
          <Label className="flex items-center gap-sm text-xs text-text-secondary cursor-pointer">
            <Checkbox
              aria-label="Show this dashboard on startup"
              checked={showDashboardOnStartup}
              onCheckedChange={(checked) => onShowDashboardChange(checked === true)}
            />
            Show this dashboard on startup
          </Label>
          <Button variant="ghost" onClick={onClose}>
            Continue without a plan
          </Button>
        </>
      }
    >
      <div className="grid grid-cols-2 gap-sm">
        <Button
          size="lg"
          variant="primary"
          onClick={onNewPlan}
          leftIcon={<Plus size={18} weight="bold" />}
        >
          Create Plan
        </Button>
        <Button
          size="lg"
          variant="secondary"
          onClick={onOpenPlan}
          leftIcon={<FolderOpen size={18} />}
        >
          Open Plan
        </Button>
      </div>
      {recentProjects.length > 0 ? (
        <section className="mt-xl">
          <h3 className="text-sm text-text-primary font-semibold mb-xs">Recent plans</h3>
          <div className="max-h-[36vh] overflow-y-auto">
            <RecentPlans projects={recentProjects} onOpen={onOpenRecent} />
          </div>
        </section>
      ) : (
        <p className="mt-md text-center text-xs text-text-muted">No recent plans</p>
      )}
    </Dialog>
  )
}
