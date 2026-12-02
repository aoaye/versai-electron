import { Monitor, Moon, Sun } from '@phosphor-icons/react'
import type { SegmentedControlItem } from './SegmentedControl'

/**
 * Shared operator theme options rendered by both WorkspaceHeader and AppearanceSection.
 */
export const THEME_CONTROL_ITEMS: SegmentedControlItem[] = [
  { id: 'dark', label: 'Dark', icon: <Moon size={12} weight="bold" />, title: 'Dark theme' },
  { id: 'light', label: 'Light', icon: <Sun size={12} weight="bold" />, title: 'Light theme' },
  {
    id: 'system',
    label: 'System',
    icon: <Monitor size={12} weight="bold" />,
    title: 'System theme'
  }
]
