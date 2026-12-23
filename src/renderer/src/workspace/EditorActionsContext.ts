import type { SongWithTags } from '../../../shared/types'
import { createContext } from 'react'
export const EditorActionsContext = createContext<{
  previewSong?: (song: SongWithTags) => void
  themes: () => void
  song: () => void
  deck: () => void
  focus: () => void
  focused: boolean
} | null>(null)
