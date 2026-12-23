import { Button } from '../components/ui/Button'
import {
  Archive,
  BookOpen,
  FilmStrip,
  ListNumbers,
  MonitorPlay,
  Question,
  Laptop,
  CornersOut,
  PencilSimple
} from '@phosphor-icons/react'
import type { BuiltinWorkflowPresetId } from '../../../shared/workspaceLayoutPresets'
const modes = [
  ['default-live', 'Live', MonitorPlay],
  ['run-show', 'Run', ListNumbers],
  ['scripture', 'Lookup', BookOpen],
  ['planning-editing', 'Plan', PencilSimple],
  ['media', 'Media', FilmStrip],
  ['editor-focus', 'Focus', CornersOut],
  ['service-review', 'Review', Archive],
  ['compact', 'Compact', Laptop]
] as const
export function WorkspaceNavigation({
  current,
  onMode,
  onHelp
}: {
  current: string | null
  onMode: (mode: BuiltinWorkflowPresetId | 'editor-focus') => void
  onHelp: () => void
}): React.JSX.Element {
  return (
    <nav className="workspace-rail" aria-label="Workspace shortcuts">
      {modes.map(([id, label, Icon]) => (
        <Button
          variant="ghost"
          size="icon"
          key={id}
          type="button"
          title={label + ' workspace'}
          aria-label={'Show ' + label}
          aria-current={current === id ? 'location' : undefined}
          onClick={() => onMode(id)}
        >
          <Icon size={20} weight={current === id ? 'fill' : 'regular'} />
          {label}
        </Button>
      ))}
      <Button
        variant="ghost"
        size="icon"
        type="button"
        className="mt-auto"
        title="Open operator help"
        aria-label="Open operator help"
        onClick={onHelp}
      >
        <Question size={20} />
        Help
      </Button>
    </nav>
  )
}
