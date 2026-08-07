import React, { useEffect, useState } from 'react'
import { useToast } from '../../ui'
import { useSettingsStore } from '../../../stores'
import { SettingsSectionChrome, SettingsRow } from './SettingsSectionChrome'
import { isSettingsRowVisible } from '../settingsSearch'

const DEFAULT_SHORTCUTS = {
  nextSlide: 'ArrowRight',
  prevSlide: 'ArrowLeft',
  goLive: 'Space',
  blackout: 'Ctrl+B',
  logo: 'Ctrl+L',
  clear: 'Escape',
  save: 'Ctrl+S',
  search: 'Ctrl+F'
}

export interface ShortcutsSectionProps {
  matchingIds: Set<string> | null
}

export const ShortcutsSection: React.FC<ShortcutsSectionProps> = ({ matchingIds }) => {
  const { toast } = useToast()
  const { shortcuts, updateSettings } = useSettingsStore()
  const [activeRecordingShortcut, setActiveRecordingShortcut] = useState<string | null>(null)
  const show = (id: string): boolean => isSettingsRowVisible(id, matchingIds)

  useEffect(() => {
    if (!activeRecordingShortcut) return

    const handleCapture = (e: KeyboardEvent): void => {
      e.preventDefault()
      e.stopPropagation()

      if (['Control', 'Shift', 'Alt', 'Meta'].includes(e.key)) {
        return
      }

      const parts: string[] = []
      if (e.ctrlKey || e.metaKey) parts.push('Ctrl')
      if (e.altKey) parts.push('Alt')
      if (e.shiftKey) parts.push('Shift')

      let key = e.key
      if (key === ' ') key = 'Space'
      if (key.length === 1) key = key.toUpperCase()

      parts.push(key)
      const shortcutStr = parts.join('+')

      const reservedShortcuts = ['Ctrl+Z', 'Ctrl+Y', 'Ctrl+C', 'Ctrl+V', 'Ctrl+X', 'Ctrl+A']
      if (reservedShortcuts.includes(shortcutStr)) {
        toast(`"${shortcutStr}" is a reserved system shortcut and cannot be reassigned.`, 'danger')
        setActiveRecordingShortcut(null)
        return
      }

      const currentShortcuts = shortcuts || DEFAULT_SHORTCUTS
      updateSettings({
        shortcuts: {
          ...currentShortcuts,
          [activeRecordingShortcut]: shortcutStr
        }
      })

      setActiveRecordingShortcut(null)
      toast(`Bound "${activeRecordingShortcut}" to ${shortcutStr}`, 'success')
    }

    window.addEventListener('keydown', handleCapture, true)
    return () => {
      window.removeEventListener('keydown', handleCapture, true)
    }
  }, [activeRecordingShortcut, shortcuts, updateSettings, toast])

  return (
    <SettingsSectionChrome
      title="Shortcuts"
      description="Configure keyboard shortcut bindings for active workspace controls."
    >
      <SettingsRow id="keyboard-shortcuts" visible={show('keyboard-shortcuts')}>
        <span className="text-xs font-semibold text-text-secondary">Custom Keyboard Shortcuts</span>
        <p className="text-[10px] text-text-muted">
          Configure keyboard shortcut bindings for active workspace controls.
        </p>
        <div className="grid grid-cols-2 gap-xs mt-2xs bg-background-secondary border border-border-subtle rounded-md p-sm">
          {Object.entries(shortcuts || DEFAULT_SHORTCUTS).map(([key, binding]) => {
            const label = key.replace(/([A-Z])/g, ' $1').replace(/^./, (str) => str.toUpperCase())
            const isRecording = activeRecordingShortcut === key

            return (
              <div
                key={key}
                className="flex justify-between items-center py-2xs text-[11px] border-b border-border-subtle/50 last:border-b-0"
              >
                <span className="text-text-secondary font-medium">{label}</span>
                <button
                  onClick={() => setActiveRecordingShortcut(isRecording ? null : key)}
                  className={`px-sm py-xs text-[10px] font-bold rounded-md border transition-all duration-fast cursor-pointer ${
                    isRecording
                      ? 'bg-status-recording text-white border-transparent animate-pulse'
                      : 'border-border text-text-secondary bg-transparent hover:text-text-primary hover:bg-background'
                  }`}
                >
                  {isRecording ? 'Press a key...' : binding}
                </button>
              </div>
            )
          })}
        </div>
      </SettingsRow>
    </SettingsSectionChrome>
  )
}
