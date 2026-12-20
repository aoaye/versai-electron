import { createContext } from 'react'
export const EditorActionsContext = createContext<{
  themes: () => void
  song: () => void
  deck: () => void
  focus: () => void
  focused: boolean
} | null>(null)
