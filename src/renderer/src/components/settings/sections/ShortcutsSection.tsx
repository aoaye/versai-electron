import React, { useEffect, useMemo, useState } from 'react'
import { Button, useToast } from '../../ui'
import { useSettingsStore } from '../../../stores'
import {
  DEFAULT_SHORTCUTS,
  SHORTCUT_CATEGORY_LABELS,
  SHORTCUT_ACTIONS,
  actionsByCategory,
  findConflicts,
  isReservedShortcut,
  mergeWithDefaults,
  normalizeChord,
  type ShortcutActionId,
  type ShortcutCategory
} from '../../../../../shared/keyboardShortcuts'
import { SettingsSectionChrome, SettingsRow } from './SettingsSectionChrome'
import { isSettingsRowVisible } from '../settingsSearch'

export interface ShortcutsSectionProps {
  matchingIds: Set<string> | null
}

const CATEGORY_ORDER: ShortcutCategory[] = ['navigation', 'presentation', 'outputs', 'application']

export const ShortcutsSection: React.FC<ShortcutsSectionProps> = ({ matchingIds }) => {
  const { toast } = useToast()
  const { shortcuts, updateSettings } = useSettingsStore()
  const [activeRecordingShortcut, setActiveRecordingShortcut] = useState<ShortcutActionId | null>(
    null
  )
  const show = (id: string): boolean => isSettingsRowVisible(id, matchingIds)

  const activeShortcuts = useMemo(() => mergeWithDefaults(shortcuts), [shortcuts])
  const grouped = useMemo(() => actionsByCategory(), [])

  useEffect(() => {
    if (!activeRecordingShortcut) return

    const handleCapture = (e: KeyboardEvent): void => {
      e.preventDefault()
      e.stopPropagation()

      // Esc cancels capture without binding (VRS-071)
      if (e.key === 'Escape') {
        setActiveRecordingShortcut(null)
        toast('Shortcut recording cancelled', 'info')
        return
      }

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
      const shortcutStr = normalizeChord(parts.join('+'))

      if (isReservedShortcut(shortcutStr)) {
        toast(`"${shortcutStr}" is a reserved system shortcut and cannot be reassigned.`, 'danger')
        setActiveRecordingShortcut(null)
        return
      }

      const conflicts = findConflicts(activeShortcuts, activeRecordingShortcut, shortcutStr)
      if (conflicts.length > 0) {
        const names = conflicts.map((c) => c.label).join(', ')
        toast(`"${shortcutStr}" is already used by ${names}. Choose another key.`, 'danger')
        setActiveRecordingShortcut(null)
        return
      }

      const label =
        SHORTCUT_ACTIONS.find((a) => a.id === activeRecordingShortcut)?.label ||
        activeRecordingShortcut

      updateSettings({
        shortcuts: {
          ...activeShortcuts,
          [activeRecordingShortcut]: shortcutStr
        }
      })

      setActiveRecordingShortcut(null)
      toast(`Bound "${label}" to ${shortcutStr}`, 'success')
    }

    window.addEventListener('keydown', handleCapture, true)
    return () => {
      window.removeEventListener('keydown', handleCapture, true)
    }
  }, [activeRecordingShortcut, activeShortcuts, updateSettings, toast])

  const resetOne = (actionId: ShortcutActionId): void => {
    const def = DEFAULT_SHORTCUTS[actionId]
    const otherUsingDefault = findConflicts(activeShortcuts, actionId, def)
    if (otherUsingDefault.length > 0) {
      toast(
        `Default "${def}" is used by ${otherUsingDefault.map((c) => c.label).join(', ')}. Free it first.`,
        'danger'
      )
      return
    }

    updateSettings({
      shortcuts: {
        ...activeShortcuts,
        [actionId]: def
      }
    })
    const label = SHORTCUT_ACTIONS.find((a) => a.id === actionId)?.label || actionId
    toast(`Reset "${label}" to ${def}`, 'info')
  }

  const restoreAllDefaults = (): void => {
    updateSettings({ shortcuts: { ...DEFAULT_SHORTCUTS } })
    setActiveRecordingShortcut(null)
    toast('All shortcuts restored to defaults', 'success')
  }

  return (
    <SettingsSectionChrome
      title="Shortcuts"
      description="Rebind keyboard actions. Click a binding, then press keys. Esc cancels recording. Keys claimed by a focused surface (lists, grids, text fields) are not remappable."
    >
      <SettingsRow id="keyboard-shortcuts" visible={show('keyboard-shortcuts')}>
        <div className="flex justify-between items-center gap-sm flex-wrap">
          <div>
            <span className="text-xs font-semibold text-text-secondary">
              Custom Keyboard Shortcuts
            </span>
            <p className="text-[10px] text-text-muted mt-3xs">
              Conflicts and reserved chords (Ctrl+Z/Y/C/V/X/A/K) are blocked. Digits 1–9 jump in the
              preview deck. Arrow, Escape, and other keys used inside a focused grid or field stay
              with that surface and cannot be rebound here.
            </p>
          </div>
          <Button variant="secondary" size="sm" onClick={restoreAllDefaults}>
            Restore Defaults
          </Button>
        </div>

        <div className="flex flex-col gap-md mt-sm">
          {CATEGORY_ORDER.map((category) => {
            const actions = grouped[category]
            if (!actions.length) return null
            return (
              <div key={category} className="flex flex-col gap-2xs">
                <h4 className="text-[10px] font-bold uppercase tracking-wider text-text-muted">
                  {SHORTCUT_CATEGORY_LABELS[category]}
                </h4>
                <div className="flex flex-col gap-2xs bg-background-field border border-border-subtle rounded-md p-sm">
                  {actions.map((action) => {
                    const binding = activeShortcuts[action.id]
                    const isRecording = activeRecordingShortcut === action.id
                    const isDefault =
                      normalizeChord(binding) === normalizeChord(DEFAULT_SHORTCUTS[action.id])

                    return (
                      <div
                        key={action.id}
                        className="flex justify-between items-center gap-sm py-2xs border-b border-border-subtle/50 last:border-b-0"
                        data-testid={`shortcut-row-${action.id}`}
                      >
                        <span className="text-[11px] text-text-secondary font-medium flex-1 min-w-0 truncate">
                          {action.label}
                        </span>
                        <div className="flex items-center gap-2xs shrink-0">
                          <button
                            type="button"
                            onClick={() =>
                              setActiveRecordingShortcut(isRecording ? null : action.id)
                            }
                            className={`min-w-[7rem] px-sm py-xs text-[10px] font-bold rounded-md border transition-all duration-fast cursor-pointer ${
                              isRecording
                                ? 'bg-status-recording text-white border-transparent animate-pulse'
                                : 'border-border text-text-secondary bg-transparent hover:text-text-primary hover:bg-background'
                            }`}
                            data-testid={`shortcut-bind-${action.id}`}
                          >
                            {isRecording ? 'Press a key...' : binding}
                          </button>
                          <button
                            type="button"
                            title="Reset to default"
                            disabled={isDefault}
                            onClick={() => resetOne(action.id)}
                            className="text-[9px] font-semibold text-text-muted hover:text-text-primary disabled:opacity-30 disabled:cursor-not-allowed bg-transparent border-0 cursor-pointer px-2xs"
                          >
                            Reset
                          </button>
                        </div>
                      </div>
                    )
                  })}
                </div>
              </div>
            )
          })}
        </div>
      </SettingsRow>
    </SettingsSectionChrome>
  )
}
