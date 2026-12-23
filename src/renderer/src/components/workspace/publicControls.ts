import { create } from 'zustand'

export type PublicTool = 'camera' | 'notices'
interface Controls {
  tool: PublicTool | null
  minimized: boolean
  open: (tool: PublicTool) => void
  minimize: () => void
  close: () => void
}

export const usePublicControls = create<Controls>((set) => ({
  tool: null,
  minimized: false,
  open: (tool) => set({ tool, minimized: false }),
  minimize: () => set({ minimized: true }),
  close: () => set({ tool: null, minimized: false })
}))
