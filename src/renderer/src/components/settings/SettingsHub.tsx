import React, { useEffect, useMemo, useState } from 'react'
import { MagnifyingGlass } from '@phosphor-icons/react'
import { Dialog } from '../ui'
import type { DisplayInfo, ProjectData } from '../../../../shared/types'
import {
  SETTINGS_SECTIONS,
  SETTINGS_SEARCH_INDEX,
  SettingsSectionId,
  resolveSettingsSearch
} from './settingsSearch'
import { GeneralSection } from './sections/GeneralSection'
import { AppearanceSection } from './sections/AppearanceSection'
import { OutputsSection } from './sections/OutputsSection'
import { MediaSection } from './sections/MediaSection'
import { AudioSection } from './sections/AudioSection'
import { ShortcutsSection } from './sections/ShortcutsSection'
import { BackupSection } from './sections/BackupSection'
import { DiagnosticsSection } from './sections/DiagnosticsSection'
import { AboutSection } from './sections/AboutSection'

export interface SettingsHubProps {
  isOpen: boolean
  onClose: () => void
  /** Live display list from App (also used for hotplug routing). */
  screens: DisplayInfo[]
  onProjectOpenSuccess: (project: ProjectData) => void
  /** Close launch overlay when opening a recent project from settings. */
  onDismissLaunch?: () => void
}

export const SettingsHub: React.FC<SettingsHubProps> = ({
  isOpen,
  onClose,
  screens,
  onProjectOpenSuccess,
  onDismissLaunch
}) => {
  const [manualSection, setManualSection] = useState<SettingsSectionId>('general')
  const [searchQuery, setSearchQuery] = useState('')

  const searchResult = useMemo(() => resolveSettingsSearch(searchQuery), [searchQuery])
  const activeSection = searchResult.section ?? manualSection

  useEffect(() => {
    if (!isOpen) return
    window.api.display?.getScreens?.()
  }, [isOpen])

  const handleClose = (): void => {
    setSearchQuery('')
    setManualSection('general')
    onClose()
  }

  const matchingIds = searchResult.matchingIds
  const noMatches = matchingIds !== null && matchingIds.size === 0

  const sidebarSections = useMemo(() => {
    if (matchingIds === null) return SETTINGS_SECTIONS
    if (matchingIds.size === 0) return SETTINGS_SECTIONS
    const matchedSections = new Set(
      SETTINGS_SEARCH_INDEX.filter((e) => matchingIds.has(e.id)).map((e) => e.section)
    )
    return SETTINGS_SECTIONS.filter((s) => matchedSections.has(s.id))
  }, [matchingIds])

  return (
    <Dialog
      isOpen={isOpen}
      onClose={handleClose}
      title="Settings"
      size="xl"
      footer={null}
      bodyClassName="p-0 overflow-hidden text-sm text-text-secondary leading-relaxed flex flex-col min-h-0"
      headerExtra={
        <div className="relative w-full max-w-md ml-auto">
          <MagnifyingGlass
            size={14}
            className="absolute left-sm top-1/2 -translate-y-1/2 text-text-muted pointer-events-none"
          />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search settings..."
            className="w-full bg-background-elevated border border-border-subtle rounded-md pl-3xl pr-sm py-2xs text-xs text-text-primary placeholder-text-muted focus:outline-none focus:border-action-primary"
            data-testid="settings-hub-search"
          />
        </div>
      }
    >
      <div className="flex h-[min(70vh,560px)] overflow-hidden bg-background-elevated">
        <nav
          className="w-[200px] shrink-0 border-r border-border-subtle bg-background-secondary p-sm overflow-y-auto min-h-0"
          data-testid="settings-hub-sidebar"
        >
          <ul className="flex flex-col gap-3xs">
            {sidebarSections.map((section) => {
              const isActive = activeSection === section.id
              return (
                <li key={section.id}>
                  <button
                    type="button"
                    onClick={() => {
                      setManualSection(section.id)
                      setSearchQuery('')
                    }}
                    className={`w-full text-left px-sm py-2xs rounded-md text-[11px] font-semibold transition-colors cursor-pointer border-0 ${
                      isActive
                        ? 'bg-action-primary text-white'
                        : 'bg-transparent text-text-secondary hover:bg-background-tertiary/70 hover:text-text-primary'
                    }`}
                    data-testid={`settings-nav-${section.id}`}
                  >
                    {section.label}
                  </button>
                </li>
              )
            })}
          </ul>
        </nav>

        <div
          className="flex-1 min-w-0 min-h-0 overflow-y-auto p-lg bg-background-elevated"
          data-testid="settings-hub-content"
        >
          {noMatches ? (
            <div className="flex flex-col items-center justify-center py-xl text-center gap-2xs">
              <p className="text-sm font-semibold text-text-primary">No settings matched</p>
              <p className="text-[11px] text-text-muted">
                Try another keyword - e.g. OBS, chroma, startup, shortcuts.
              </p>
            </div>
          ) : (
            <>
              {activeSection === 'general' && (
                <GeneralSection
                  matchingIds={matchingIds}
                  onProjectOpenSuccess={onProjectOpenSuccess}
                  onClose={handleClose}
                  onDismissLaunch={onDismissLaunch}
                />
              )}
              {activeSection === 'appearance' && <AppearanceSection matchingIds={matchingIds} />}
              {activeSection === 'outputs' && (
                <OutputsSection matchingIds={matchingIds} screens={screens} />
              )}
              {activeSection === 'media' && <MediaSection matchingIds={matchingIds} />}
              {activeSection === 'audio' && <AudioSection matchingIds={matchingIds} />}
              {activeSection === 'shortcuts' && <ShortcutsSection matchingIds={matchingIds} />}
              {activeSection === 'backup' && <BackupSection matchingIds={matchingIds} />}
              {activeSection === 'diagnostics' && (
                <DiagnosticsSection
                  matchingIds={matchingIds}
                  isActive={isOpen && activeSection === 'diagnostics'}
                />
              )}
              {activeSection === 'about' && <AboutSection matchingIds={matchingIds} />}
            </>
          )}
        </div>
      </div>
    </Dialog>
  )
}
