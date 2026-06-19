export interface WindowState {
  x?: number
  y?: number
  width?: number
  height?: number
  isMaximized?: boolean
}

export interface IpcResponse<T = unknown> {
  success: boolean
  data?: T
  error?: {
    message: string
    code?: string
  }
}

export interface DisplayInfo {
  id: number
  label: string
  bounds: {
    x: number
    y: number
    width: number
    height: number
  }
  isPrimary: boolean
}

export interface ProjectMetadata {
  id: string
  name: string
  path: string
  lastModified: number
}

export interface PanelStates {
  leftCollapsed: boolean
  topCenterCollapsed: boolean
  bottomCollapsed: boolean
}

export interface KeyboardShortcuts {
  nextSlide: string
  prevSlide: string
  goLive: string
  blackout: string
  logo: string
  clear: string
  save: string
  search: string
}

export interface AppSettings {
  theme: 'light' | 'dark' | 'system'
  language: string
  autoUpdate: boolean
  panelStates?: PanelStates
  selectedTab?: string
  recentProjects?: ProjectMetadata[]
  startupBehavior?: 'dashboard' | 'last-project' | 'new-project'
  shortcuts?: KeyboardShortcuts
}

export interface UpdateStatus {
  status: 'available' | 'not-available'
  version?: string
  releaseNotes?: string
}

export interface VersaiAPI {
  fs: {
    selectDirectory: () => Promise<IpcResponse<string>>
    readFile: (path: string) => Promise<IpcResponse<string>>
    writeFile: (path: string, content: string) => Promise<IpcResponse<void>>
  }
  db: {
    query: (sql: string, params?: unknown[]) => Promise<IpcResponse<unknown[]>>
    execute: (sql: string, params?: unknown[]) => Promise<IpcResponse<void>>
  }
  display: {
    getScreens: () => Promise<IpcResponse<DisplayInfo[]>>
    getPrimaryScreen: () => Promise<IpcResponse<DisplayInfo>>
  }
  settings: {
    get: () => Promise<IpcResponse<AppSettings>>
    update: (settings: Partial<AppSettings>) => Promise<IpcResponse<void>>
  }
  project: {
    create: (name: string, path: string) => Promise<IpcResponse<ProjectMetadata>>
    open: (path: string) => Promise<IpcResponse<ProjectMetadata>>
    save: (metadata: ProjectMetadata) => Promise<IpcResponse<void>>
  }
  app: {
    signalReady: () => void
    onMenuAction: (callback: (action: string) => void) => () => void
    checkForUpdates: () => Promise<IpcResponse<UpdateStatus>>
    downloadUpdate: () => Promise<IpcResponse<void>>
    installUpdate: () => Promise<IpcResponse<void>>
    exportBackup: () => Promise<IpcResponse<void>>
    importBackup: () => Promise<IpcResponse<void>>
  }
}
