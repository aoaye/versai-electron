import { CaretRight, FileText } from '@phosphor-icons/react'
import type { ProjectMetadata } from '../../../../shared/types'
import { Button } from '../ui'

interface RecentPlansProps {
  projects: ProjectMetadata[]
  onOpen: (project: ProjectMetadata) => void
}

export function RecentPlans({ projects, onOpen }: RecentPlansProps): React.JSX.Element {
  if (!projects.length) return <p className="text-sm text-text-muted">No recent plans</p>

  return (
    <ul className="divide-y divide-border-subtle">
      {projects.map((project) => (
        <li key={project.path}>
          <Button
            variant="ghost"
            onClick={() => onOpen(project)}
            className="w-full h-auto gap-md px-sm py-sm text-left font-normal"
            title={project.path}
          >
            <FileText size={20} className="text-text-muted" />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium text-text-primary">
                {project.name}
              </span>
              <span className="block truncate text-xs text-text-secondary" dir="auto">
                {project.path}
              </span>
            </span>
            <CaretRight size={14} className="text-text-muted" />
          </Button>
        </li>
      ))}
    </ul>
  )
}
