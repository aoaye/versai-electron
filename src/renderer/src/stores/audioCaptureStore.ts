import { create } from 'zustand'
import type { AudioDeviceInfo } from '../../../shared/audioCapture'

export type AudioPermissionState = 'unknown' | 'granted' | 'denied'

interface AudioCaptureUiState {
  devices: AudioDeviceInfo[]
  levelRms: number
  isCapturing: boolean
  permission: AudioPermissionState
  error: string | null
  transcriptionError: string | null
  setDevices: (devices: AudioDeviceInfo[]) => void
  setLevelRms: (levelRms: number) => void
  setIsCapturing: (isCapturing: boolean) => void
  setPermission: (permission: AudioPermissionState) => void
  setError: (error: string | null) => void
  setTranscriptionError: (transcriptionError: string | null) => void
}

export const useAudioCaptureStore = create<AudioCaptureUiState>((set) => ({
  devices: [],
  levelRms: 0,
  isCapturing: false,
  permission: 'unknown',
  error: null,
  transcriptionError: null,
  setDevices: (devices) => set({ devices }),
  setLevelRms: (levelRms) => set({ levelRms }),
  setIsCapturing: (isCapturing) => set({ isCapturing }),
  setPermission: (permission) => set({ permission }),
  setError: (error) => set({ error }),
  setTranscriptionError: (transcriptionError) => set({ transcriptionError })
}))
