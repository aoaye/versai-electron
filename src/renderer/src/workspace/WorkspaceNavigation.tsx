import { Button } from '../components/ui/Button'
import {
  Archive,
  BookOpen,
  FilmStrip,
  ListNumbers,
  Microphone,
  MonitorPlay,
  MusicNotes,
  Question,
  type Icon
} from '@phosphor-icons/react'
import type { WorkspacePanelId } from '../../../shared/workspacePanels'

type LibraryTab = 'songs' | 'scriptures'

interface Destination {
  panel: WorkspacePanelId
  tab?: LibraryTab
  label: string
  icon: Icon
}

const destinations: Destination[] = [
  { panel: 'service-flow', label: 'Agenda', icon: ListNumbers },
  { panel: 'library-browser', tab: 'songs', label: 'Songs', icon: MusicNotes },
  { panel: 'library-browser', tab: 'scriptures', label: 'Scripture', icon: BookOpen },
  { panel: 'media-browser', label: 'Media', icon: FilmStrip },
  { panel: 'live-transcript', label: 'Transcript', icon: Microphone },
  { panel: 'output-preview', label: 'Output', icon: MonitorPlay },
  { panel: 'archive', label: 'Archive', icon: Archive }
]

interface Props {
  activePanel: WorkspacePanelId | null
  libraryTab: LibraryTab
  onPanel: (panel: WorkspacePanelId) => void
  onLibrary: (tab: LibraryTab) => void
  onHelp: () => void
}

export function WorkspaceNavigation({
  activePanel,
  libraryTab,
  onPanel,
  onLibrary,
  onHelp
}: Props): React.JSX.Element {
  return (
    <nav className="workspace-rail" aria-label="Workspace shortcuts">
      {destinations.map(({ panel, tab, label, icon: Symbol }) => {
        const active = panel === activePanel && (!tab || tab === libraryTab)
        return (
          <Button
            variant="ghost"
            size="icon"
            key={tab ?? panel}
            type="button"
            title={label}
            aria-label={'Show ' + label}
            aria-current={active ? 'location' : undefined}
            onClick={() => (tab ? onLibrary(tab) : onPanel(panel))}
          >
            <Symbol size={20} weight={active ? 'fill' : 'regular'} />
            {label}
          </Button>
        )
      })}
      <Button
        variant="ghost"
        size="icon"
        type="button"
        className="mt-auto"
        aria-label="Open operator help"
        onClick={onHelp}
      >
        <Question size={20} />
        Help
      </Button>
    </nav>
  )
}
