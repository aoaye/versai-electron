import { createContext } from 'react'
export const EditorActionsContext = createContext<{
  song: () => void
  deck: () => void
  focus: () => void
  focused: boolean
} | null>(null)
