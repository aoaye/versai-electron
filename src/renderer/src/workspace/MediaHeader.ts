import { createContext } from 'react'

// Scoped per workspace, including when Dockview moves a group to another window.
export const MediaHeaderHost = createContext<HTMLElement | null>(null)
export const RegisterMediaHeader = createContext<React.RefCallback<HTMLDivElement> | null>(null)
