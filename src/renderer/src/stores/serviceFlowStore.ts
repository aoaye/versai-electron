import { create } from 'zustand'
import { ServiceItem } from '../components/workspace/ServiceFlow'

export interface ServiceFlowState {
  items: ServiceItem[]
  activeId: string
  setItems: (items: ServiceItem[]) => void
  setActiveId: (id: string) => void
}

export const useServiceFlowStore = create<ServiceFlowState>((set) => ({
  items: [],
  activeId: '',
  setItems: (items) => set({ items }),
  setActiveId: (activeId) => set({ activeId })
}))
