import { create } from 'zustand'

export interface OutputState {
  isBlackout: boolean
  isLogoOnly: boolean
  liveOutputText: string
  isNdiConnected: boolean
  setBlackout: (blackout: boolean) => void
  setLogoOnly: (logoOnly: boolean) => void
  setLiveOutputText: (text: string) => void
  setNdiConnected: (connected: boolean) => void
}

export const useOutputStore = create<OutputState>((set) => ({
  isBlackout: false,
  isLogoOnly: false,
  liveOutputText: '',
  isNdiConnected: true, // Default to true as referenced in layout or templates
  setBlackout: (isBlackout) => set({ isBlackout }),
  setLogoOnly: (isLogoOnly) => set({ isLogoOnly }),
  setLiveOutputText: (liveOutputText) => set({ liveOutputText }),
  setNdiConnected: (isNdiConnected) => set({ isNdiConnected })
}))
