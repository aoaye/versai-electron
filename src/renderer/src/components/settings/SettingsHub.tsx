import React, { useEffect, useMemo, useState } from 'react'
import {
  SlidersHorizontal,
  UserCircle,
  Palette,
  Monitor,
  Books,
  Microphone,
  Broadcast,
  Keyboard,
  HardDrive,
  Pulse,
  Info
} from '@phosphor-icons/react'
import { Dialog, Button, SearchInput } from '../ui'
import type { DisplayInfo, ProjectMetadata } from '../../../../shared/types'
import {
  SETTINGS_SECTIONS,
  SETTINGS_SEARCH_INDEX,
  SettingsSectionId,
  resolveSettingsSearch
} from './settingsSearch'
import { GeneralSection } from './sections/GeneralSection'
import { AccountSection } from './sections/AccountSection'
import { AppearanceSection } from './sections/AppearanceSection'
import { OutputsSection } from './sections/OutputsSection'
import { MediaSection } from './sections/MediaSection'
import { AudioSection } from './sections/AudioSection'
import { LocalControlSection } from './sections/LocalControlSection'
import { ShortcutsSection } from './sections/ShortcutsSection'
import { BackupSection } from './sections/BackupSection'
import { DiagnosticsSection } from './sections/DiagnosticsSection'
import { AboutSection } from './sections/AboutSection'

export interface SettingsHubProps {
  isOpen: boolean
  onClose: () => void
  /** Optional section to select when opening Settings via a targeted shortcut (e.g. TitleBar mic pill). */
  initialSection?: SettingsSectionId
  /** Live display list from App (also used for hotplug routing). */
  screens: DisplayInfo[]
  onOpenRecent: (project: ProjectMetadata) => Promise<boolean>
}

const sectionIcons = {
  general: SlidersHorizontal,
  account: UserCircle,
  appearance: Palette,
  outputs: Monitor,
  media: Books,
  audio: Microphone,
  localControl: Broadcast,
  shortcuts: Keyboard,
  backup: HardDrive,
  diagnostics: Pulse,
  about: Info
}

export const SettingsHub: React.FC<SettingsHubProps> = ({
  isOpen,
  onClose,
  initialSection,
  screens,
  onOpenRecent
}) => {
  const baseSection = initialSection ?? 'general'
  const [sectionOverride, setSectionOverride] = useState<{
    base: SettingsSectionId
    section: SettingsSectionId
  } | null>(null)
  const [searchQuery, setSearchQuery] = useState('')
  const search = React.useRef<HTMLInputElement>(null)
  const content = React.useRef<HTMLDivElement>(null)

  const manualSection =
    sectionOverride && sectionOverride.base === baseSection ? sectionOverride.section : baseSection
  const searchResult = useMemo(() => resolveSettingsSearch(searchQuery), [searchQuery])
  const activeSection = searchResult.section ?? manualSection

  useEffect(() => {
    if (!isOpen) return
    window.api.display?.getScreens?.()
  }, [isOpen])

  React.useLayoutEffect(() => {
    if (content.current) content.current.scrollTop = 0
  }, [activeSection, searchQuery])

  const handleClose = (): void => {
    setSearchQuery('')
    setSectionOverride(null)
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
      contentProps={{
        className: 'w-[96vw]',
        onOpenAutoFocus: (event) => {
          event.preventDefault()
          search.current?.focus()
        }
      }}
    >
      <div className="flex h-[min(74vh,680px)] min-h-0 overflow-hidden bg-background-elevated">
        <nav
          aria-label="Settings sections"
          className="flex w-[232px] flex-col shrink-0 border-r border-border-subtle bg-background p-md min-h-0 gap-md"
          data-testid="settings-hub-sidebar"
        >
          <SearchInput
            ref={search}
            type="search"
            value={searchQuery}
            onChange={setSearchQuery}
            placeholder="Search settings"
            inputSize="md"
            clearable={false}
            data-testid="settings-hub-search"
            aria-label="Search settings"
          />
          <ul className="flex flex-col gap-2xs min-h-0 overflow-y-auto">
            {sidebarSections.map((section) => {
              const isActive = !noMatches && activeSection === section.id
              const Icon = sectionIcons[section.id]
              return (
                <li key={section.id}>
                  <Button
                    type="button"
                    variant="ghost"
                    aria-current={isActive ? 'page' : undefined}
                    leftIcon={<Icon size={17} weight={isActive ? 'fill' : 'regular'} />}
                    size="sm"
                    onClick={() => {
                      setSectionOverride({ base: baseSection, section: section.id })
                      setSearchQuery('')
                    }}
                    className={`w-full h-auto min-h-9 justify-start gap-sm whitespace-normal py-xs px-sm text-left text-[13px] font-medium ${
                      isActive
                        ? 'bg-action-primary/10 text-action-primary hover:bg-action-primary/15'
                        : 'text-text-secondary hover:bg-background-secondary'
                    }`}
                    data-testid={`settings-nav-${section.id}`}
                  >
                    {section.label}
                  </Button>
                </li>
              )
            })}
          </ul>
        </nav>

        <div
          ref={content}
          className="flex-1 min-w-0 min-h-0 overflow-y-auto px-xl py-lg bg-background-elevated"
          data-testid="settings-hub-content"
        >
          {noMatches ? (
            <div className="flex flex-col items-center justify-center py-xl text-center gap-2xs">
              <p className="text-sm font-semibold text-text-primary">No settings matched</p>
              <p className="text-xs text-text-muted">
                Try a control name such as Microphone or Shortcuts.
              </p>
              <Button
                className="mt-md"
                onClick={() => {
                  setSearchQuery('')
                  search.current?.focus()
                }}
              >
                Clear search
              </Button>
            </div>
          ) : (
            <>
              {activeSection === 'general' && (
                <GeneralSection
                  matchingIds={matchingIds}
                  onOpenRecent={onOpenRecent}
                  onClose={handleClose}
                />
              )}
              {activeSection === 'account' && <AccountSection matchingIds={matchingIds} />}
              {activeSection === 'appearance' && <AppearanceSection matchingIds={matchingIds} />}
              {activeSection === 'outputs' && (
                <OutputsSection matchingIds={matchingIds} screens={screens} />
              )}
              {activeSection === 'media' && <MediaSection matchingIds={matchingIds} />}
              {activeSection === 'audio' && <AudioSection matchingIds={matchingIds} />}
              {activeSection === 'localControl' && (
                <LocalControlSection matchingIds={matchingIds} />
              )}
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
