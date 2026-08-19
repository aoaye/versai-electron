import React from 'react'
import { Button, Checkbox, Dialog, Label } from '../../ui'
import type { ProjectMetadata } from '../../../../../shared/types'
import versaiLogoWhite from '../../../assets/logos/versai-white.png'
import versaiLogoBlack from '../../../assets/logos/versai-black.png'

export interface LaunchBackdropProps {
  isDark: boolean
}

export const LaunchBackdrop: React.FC<LaunchBackdropProps> = ({ isDark }) => {
  return (
    <div className="absolute inset-0 z-[45] bg-background flex items-center justify-center overflow-hidden">
      {/* Subtle animated background grid */}
      <div
        className="absolute inset-0 opacity-[0.04]"
        style={{
          backgroundImage:
            'linear-gradient(var(--border-subtle) 1px, transparent 1px), linear-gradient(90deg, var(--border-subtle) 1px, transparent 1px)',
          backgroundSize: '48px 48px'
        }}
      />
      {/* Soft radial glow in brand colour */}
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_60%_50%_at_50%_50%,rgba(92,124,255,0.08),transparent)]" />
      {/* Brand wordmark — real VersAI logo */}
      <div className="relative flex flex-col items-center gap-sm select-none pointer-events-none">
        <img
          src={isDark ? versaiLogoWhite : versaiLogoBlack}
          alt="VersAI"
          className="h-16 w-auto max-w-xs object-contain drop-shadow-[0_4px_24px_rgba(92,124,255,0.18)]"
          draggable={false}
        />
        <span className="text-[11px] font-medium text-text-muted tracking-widest uppercase">
          Worship Presentation System
        </span>
      </div>
    </div>
  )
}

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
      size="xl"
      bodyClassName="p-lg overflow-y-auto text-sm text-text-secondary leading-relaxed bg-background-elevated"
      footer={
        <div className="flex justify-between items-center w-full">
          <Label className="flex items-center gap-xs text-[11px] text-text-secondary cursor-pointer select-none font-normal">
            <Checkbox
              checked={showDashboardOnStartup}
              onCheckedChange={(checked) => onShowDashboardChange(checked === true)}
              aria-label="Show this dashboard on startup"
            />
            Show this dashboard on startup
          </Label>
        </div>
      }
    >
      <div className="grid grid-cols-1 md:grid-cols-5 gap-md py-sm">
        {/* Left Column: Quick Actions (3/5 width) */}
        <div className="md:col-span-3 flex flex-col gap-sm pr-md border-r border-border-subtle/50">
          <div className="flex flex-col gap-2xs">
            <h3 className="text-sm font-semibold text-text-primary">Get Started</h3>
            <p className="text-[11px] text-text-muted">
              Create a new workspace or open an existing presentation project.
            </p>
          </div>

          <div className="flex flex-col gap-sm mt-xs">
            {/* New Service Plan Button */}
            <Button
              variant="ghost"
              onClick={onNewPlan}
              className="w-full h-auto text-left p-md border border-border-subtle bg-background-field hover:bg-background-secondary hover:border-border-strong rounded-xl transition-all duration-fast flex items-center gap-md group justify-start"
            >
              <div className="p-sm bg-action-primary/10 text-action-primary rounded-lg group-hover:bg-action-primary group-hover:text-white transition-all duration-fast flex items-center justify-center">
                <svg
                  className="h-5 w-5"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                  strokeWidth="2.5"
                >
                  <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" />
                </svg>
              </div>
              <div>
                <h4 className="text-xs font-bold text-text-primary group-hover:text-action-primary transition-colors duration-fast">
                  New Service Plan
                </h4>
                <p className="text-[10px] text-text-muted mt-2xs">
                  Create a new service from scratch with empty agenda and timeline.
                </p>
              </div>
            </Button>

            {/* Open Existing Button */}
            <Button
              variant="ghost"
              onClick={onOpenPlan}
              className="w-full h-auto text-left p-md border border-border-subtle bg-background-field hover:bg-background-secondary hover:border-border-strong rounded-xl transition-all duration-fast flex items-center gap-md group justify-start"
            >
              <div className="p-sm bg-action-primary/10 text-action-primary rounded-lg group-hover:bg-action-primary group-hover:text-white transition-all duration-fast flex items-center justify-center">
                <svg
                  className="h-5 w-5"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                  strokeWidth="2.5"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M3 7v10a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2h-6l-2-2H5a2 2 0 00-2 2z"
                  />
                </svg>
              </div>
              <div>
                <h4 className="text-xs font-bold text-text-primary group-hover:text-action-primary transition-colors duration-fast">
                  Open Existing Plan
                </h4>
                <p className="text-[10px] text-text-muted mt-2xs">
                  Browse local folder directory to select and open an existing worship agenda.
                </p>
              </div>
            </Button>
          </div>
        </div>

        {/* Right Column: Recent Projects (2/5 width) */}
        <div className="md:col-span-2 flex flex-col gap-sm pl-md">
          <div className="flex flex-col gap-2xs">
            <h3 className="text-sm font-semibold text-text-primary">Recent Services</h3>
            <p className="text-[11px] text-text-muted">Quickly resume a recent worship plan.</p>
          </div>

          <div className="flex flex-col gap-xs max-h-[300px] overflow-y-auto mt-xs">
            {recentProjects && recentProjects.length > 0 ? (
              recentProjects.map((project, index) => (
                <Button
                  key={project.path}
                  variant="ghost"
                  onClick={() => {
                    onOpenRecent(project)
                  }}
                  className="w-full h-auto text-left p-sm border border-border-subtle bg-background-field hover:bg-background-secondary hover:border-border-strong rounded-lg transition-all duration-fast flex justify-between items-center group"
                >
                  <div className="flex flex-col truncate flex-1 pr-sm text-left">
                    <div className="flex items-center gap-2xs">
                      <span className="text-[11px] font-semibold text-text-secondary group-hover:text-text-primary truncate transition-colors duration-fast">
                        {project.name}
                      </span>
                      {index === 0 && (
                        <span className="text-[8px] bg-action-success/15 text-action-success font-extrabold px-xs py-[2px] rounded-full border border-action-success/30 flex-shrink-0 animate-pulse">
                          Last Service
                        </span>
                      )}
                    </div>
                    <span
                      className="text-[9px] text-text-muted truncate font-mono mt-3xs"
                      title={project.path}
                    >
                      {project.path}
                    </span>
                  </div>
                </Button>
              ))
            ) : (
              <div className="h-[120px] border border-dashed border-border-subtle rounded-xl flex flex-col items-center justify-center p-sm text-center bg-background-field/50">
                <span className="text-xs text-text-muted font-medium">No recent services</span>
                <p className="text-[10px] text-text-muted/75 mt-xs">
                  Your worship plans will list here.
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
    </Dialog>
  )
}
