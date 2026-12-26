import React, { useEffect, useMemo, useState } from 'react'
import {
  SlidersHorizontal,
  SquaresFour,
  MusicNotes,
  Images,
  PresentationChart,
  Sparkle,
  Database,
  Stamp,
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
import { SettingsSectionChrome, SettingsToggleRow } from './sections/SettingsSectionChrome'
import { useSettingsStore } from '../../stores/settingsStore'
import { AppearanceSection, ChurchLogoSettings } from './sections/AppearanceSection'
import { OutputsSection } from './sections/OutputsSection'
import { LibraryReview } from './sections/LibraryReview'
import { MediaSection } from './sections/MediaSection'
import { AudioSection } from './sections/AudioSection'
import { ModelsHubPanel } from './sections/ModelsHubPanel'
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
  initialRow?: string
  /** Live display list from App (also used for hotplug routing). */
  screens: DisplayInfo[]
  onResetWorkspaceLayout?: () => void
  onOpenRecent: (project: ProjectMetadata) => Promise<boolean>
}

const sectionIcons = {
  general: SlidersHorizontal,
  account: UserCircle,
  appearance: Palette,
  outputs: Monitor,
  workspace: SquaresFour,
  songs: MusicNotes,
  scripture: Books,
  media: Images,
  branding: Stamp,
  presentation: PresentationChart,
  ai: Sparkle,
  storage: Database,
  audio: Microphone,
  localControl: Broadcast,
  shortcuts: Keyboard,
  backup: HardDrive,
  diagnostics: Pulse,
  about: Info
}

function QuickAccessSetting({
  library
}: {
  library: 'media' | 'slides' | 'songs'
}): React.JSX.Element {
  const collapsed = useSettingsStore((s) => s.quickAccessCollapsed[library])
  const setCollapsed = useSettingsStore((s) => s.setQuickAccessCollapsed)
  const id = 'quick-' + library
  const label = { songs: 'songs', slides: 'slide decks', media: 'media' }[library]
  return (
    <SettingsToggleRow
      id={id}
      htmlFor={id}
      visible
      label={`Expand quick access for ${label}`}
      tooltip="Show pinned, recent and frequently used items when available."
      checked={collapsed === false}
      onCheckedChange={(expanded) => void setCollapsed(library, !expanded)}
    />
  )
}

export const SettingsHub: React.FC<SettingsHubProps> = ({
  isOpen,
  onClose,
  initialSection,
  initialRow,
  screens,
  onResetWorkspaceLayout,
  onOpenRecent
}) => {
  const target = SETTINGS_SEARCH_INDEX.find((entry) => entry.id === initialRow)
  const baseSection = target?.section ?? initialSection ?? 'general'
  const [sectionOverride, setSectionOverride] = useState<{
    base: SettingsSectionId
    section: SettingsSectionId
  } | null>(null)
  const [searchQuery, setSearchQuery] = useState('')
  const [selectedMatch, setSelectedMatch] = useState<SettingsSectionId | null>(null)
  const search = React.useRef<HTMLInputElement>(null)
  const content = React.useRef<HTMLDivElement>(null)

  const manualSection =
    sectionOverride && sectionOverride.base === baseSection ? sectionOverride.section : baseSection
  const searchResult = useMemo(() => resolveSettingsSearch(searchQuery), [searchQuery])
  const activeSection = selectedMatch ?? searchResult.section ?? manualSection
  const page = SETTINGS_SECTIONS.find((s) => s.id === activeSection)!
  const activeLink = React.useRef<HTMLButtonElement>(null)
  React.useLayoutEffect(() => {
    if (isOpen) activeLink.current?.scrollIntoView?.({ block: 'nearest' })
  }, [isOpen, activeSection, searchQuery])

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
    setSelectedMatch(null)
    onClose()
  }

  const matchingIds = searchResult.matchingIds
  const noMatches = matchingIds !== null && matchingIds.size === 0

  const pageRows = useMemo(
    () =>
      new Set(
        SETTINGS_SEARCH_INDEX.filter(
          (entry) => entry.section === activeSection && (!matchingIds || matchingIds.has(entry.id))
        ).map((entry) => entry.id)
      ),
    [activeSection, matchingIds]
  )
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
          const row =
            target &&
            content.current?.querySelector<HTMLElement>(`[data-settings-row="${target.id}"]`)
          const control = row?.querySelector<HTMLElement>(
            'button:enabled, input:enabled, select:enabled'
          )
          if (control) {
            control.focus({ preventScroll: true })
            row?.scrollIntoView?.({ block: 'center' })
          } else {
            search.current?.focus()
          }
        }
      }}
    >
      <div className="flex h-[min(74vh,680px)] min-h-0 overflow-hidden bg-background-elevated">
        <nav
          aria-label="Settings sections"
          className="flex w-[min(252px,35vw)] flex-col shrink-0 border-r border-border-subtle bg-background p-md min-h-0 gap-md"
          data-testid="settings-hub-sidebar"
        >
          <SearchInput
            ref={search}
            type="search"
            value={searchQuery}
            onChange={(query) => {
              setSearchQuery(query)
              setSelectedMatch(null)
            }}
            placeholder="Search settings"
            inputSize="md"
            clearable={false}
            data-testid="settings-hub-search"
            aria-label="Search settings"
          />
          <ul className="flex flex-col gap-2xs min-h-0 overflow-y-auto">
            {sidebarSections.map((section, index) => {
              const isActive = !noMatches && activeSection === section.id
              const Icon = sectionIcons[section.id]
              return (
                <li key={section.id}>
                  {sidebarSections[index - 1]?.group !== section.group && (
                    <div
                      className={`px-sm pb-xs text-xs font-medium text-text-muted ${index ? 'pt-md' : ''}`}
                    >
                      {section.group}
                    </div>
                  )}
                  <Button
                    ref={isActive ? activeLink : undefined}
                    type="button"
                    variant="ghost"
                    aria-current={isActive ? 'page' : undefined}
                    leftIcon={<Icon size={17} weight={isActive ? 'fill' : 'regular'} />}
                    size="sm"
                    onClick={() => {
                      setSectionOverride({ base: baseSection, section: section.id })
                      if (matchingIds && !noMatches) setSelectedMatch(section.id)
                      else setSearchQuery('')
                    }}
                    className={`w-full h-auto min-h-8 justify-start gap-sm whitespace-normal py-xs px-sm text-left text-[13px] font-medium ${
                      isActive
                        ? 'bg-background-secondary text-text-link hover:bg-background-secondary'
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
            <SettingsSectionChrome
              key={activeSection}
              title={activeSection === 'shortcuts' ? 'Shortcuts' : page.label}
              description={page.description}
            >
              {pageRows.has('workspace-layout') && onResetWorkspaceLayout && (
                <div>
                  <Button variant="secondary" onClick={onResetWorkspaceLayout}>
                    Reset workspace layout
                  </Button>
                  <p className="mt-xs text-xs text-text-secondary">
                    Restore the default panels without changing your plan or live output.
                  </p>
                </div>
              )}
              {pageRows.has('church-logo') && <ChurchLogoSettings matchingIds={pageRows} />}
              {['general', 'workspace', 'presentation', 'branding', 'ai'].includes(
                activeSection
              ) && (
                <GeneralSection
                  matchingIds={pageRows}
                  onOpenRecent={onOpenRecent}
                  onClose={handleClose}
                />
              )}
              {activeSection === 'account' && <AccountSection matchingIds={matchingIds} />}
              {activeSection === 'appearance' && <AppearanceSection matchingIds={matchingIds} />}
              {['presentation', 'branding', 'outputs'].includes(activeSection) && (
                <OutputsSection matchingIds={pageRows} screens={screens} />
              )}
              {(activeSection === 'songs' || activeSection === 'scripture') && (
                <MediaSection matchingIds={pageRows} />
              )}
              {pageRows.has('library-review') && <LibraryReview />}
              {(['songs', 'media', 'slides'] as const).map((library) =>
                pageRows.has('quick-' + library) ? (
                  <QuickAccessSetting key={library} library={library} />
                ) : null
              )}
              {activeSection === 'localControl' && (
                <LocalControlSection matchingIds={matchingIds} />
              )}
              {activeSection === 'ai' &&
                (matchingIds === null || pageRows.has('local-ai-assistant')) && <ModelsHubPanel />}
              {['audio', 'ai', 'storage', 'localControl'].includes(activeSection) && (
                <AudioSection
                  matchingIds={pageRows}
                  searching={matchingIds !== null || activeSection === 'storage'}
                  advancedLabel={
                    activeSection === 'audio'
                      ? 'Routing and voice detection'
                      : activeSection === 'ai'
                        ? 'Suggestion and lyric diagnostics'
                        : 'Timecode inputs and diagnostics'
                  }
                />
              )}
              {activeSection === 'shortcuts' && <ShortcutsSection matchingIds={matchingIds} />}
              {activeSection === 'backup' && <BackupSection matchingIds={matchingIds} />}
              {activeSection === 'diagnostics' && (
                <DiagnosticsSection matchingIds={matchingIds} isActive={isOpen} />
              )}
              {activeSection === 'about' && <AboutSection matchingIds={matchingIds} />}
            </SettingsSectionChrome>
          )}
        </div>
      </div>
    </Dialog>
  )
}
