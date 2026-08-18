import * as React from 'react'
import { DotsSixVertical } from '@phosphor-icons/react'
import {
  Panel,
  Group,
  Separator,
  type GroupProps,
  type PanelProps,
  type SeparatorProps
} from 'react-resizable-panels'

import { cn } from '@/lib/utils'

const ResizablePanelGroup = ({ className, ...props }: GroupProps): React.JSX.Element => (
  <Group className={cn('flex h-full min-h-0 min-w-0 w-full', className)} {...props} />
)

const ResizablePanel = Panel as React.ComponentType<PanelProps>

const ResizableHandle = ({
  withHandle,
  className,
  children,
  ...props
}: SeparatorProps & {
  withHandle?: boolean
}): React.JSX.Element => (
  <Separator
    className={cn(
      'relative flex items-center justify-center bg-border focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring focus-visible:ring-offset-1',
      'w-px after:absolute after:inset-y-0 after:left-1/2 after:w-1 after:-translate-x-1/2',
      'aria-[orientation=horizontal]:h-px aria-[orientation=horizontal]:w-full aria-[orientation=horizontal]:after:left-0 aria-[orientation=horizontal]:after:h-1 aria-[orientation=horizontal]:after:w-full aria-[orientation=horizontal]:after:-translate-y-1/2 aria-[orientation=horizontal]:after:translate-x-0',
      '[&[aria-orientation=horizontal]>div]:rotate-90',
      className
    )}
    {...props}
  >
    {withHandle && (
      <div className="pointer-events-none z-10 flex h-4 w-3 items-center justify-center rounded-sm border bg-border">
        <DotsSixVertical className="h-2.5 w-2.5" />
      </div>
    )}
    {children}
  </Separator>
)

export { ResizablePanelGroup, ResizablePanel, ResizableHandle }
