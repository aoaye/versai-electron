import React from 'react'
import { Button, Dialog, Input } from '../../ui'
import { useSettingsStore } from '../../../stores'

export interface ScriptureStyleDialogProps {
  isOpen: boolean
  onClose: () => void
}

const cardSelected = 'border-action-primary ring-1 ring-action-primary/30'
const cardBase =
  'flex flex-col items-center p-sm rounded-xl border bg-background-secondary/40 hover:bg-background-secondary transition-all cursor-pointer text-left h-auto'

export const ScriptureStyleDialog: React.FC<ScriptureStyleDialogProps> = ({ isOpen, onClose }) => {
  const {
    updateSettings,
    scriptureFont,
    scriptureLayout,
    scriptureBackground,
    scriptureBackgroundCustomColor,
    scriptureVerseLayout
  } = useSettingsStore()

  return (
    <Dialog
      isOpen={isOpen}
      onClose={onClose}
      title="Scripture Style Settings"
      size="lg"
      align="top"
    >
      <div className="flex flex-col gap-lg py-xs">
        {/* Category: Layout */}
        <div>
          <h3 className="text-xs font-bold uppercase tracking-wider text-text-muted mb-sm">
            Output Layout
          </h3>
          <div className="grid grid-cols-2 gap-md">
            {/* Fullscreen Card */}
            <Button
              type="button"
              variant="ghost"
              onClick={() => updateSettings({ scriptureLayout: 'fullscreen' })}
              className={`${cardBase} ${
                scriptureLayout === 'fullscreen' ? cardSelected : 'border-border-subtle'
              }`}
            >
              <div className="w-full aspect-video bg-black rounded-lg border border-border flex items-center justify-center p-xs relative overflow-hidden mb-xs">
                <span className="text-[6px] text-white font-bold leading-normal font-sans text-center max-w-[80%]">
                  &quot;For God so loved the world, that he gave his only Son...&quot;
                </span>
              </div>
              <span className="text-xs font-bold text-text-primary">Full Screen</span>
              <span className="text-[9px] text-text-muted mt-[2px]">Centered text overlay</span>
            </Button>

            {/* Lower Third Card */}
            <Button
              type="button"
              variant="ghost"
              onClick={() => updateSettings({ scriptureLayout: 'lower-third' })}
              className={`${cardBase} ${
                scriptureLayout === 'lower-third' ? cardSelected : 'border-border-subtle'
              }`}
            >
              <div className="w-full aspect-video bg-black rounded-lg border border-border flex items-end justify-center p-xs relative overflow-hidden mb-xs">
                <div className="w-[90%] bg-black/75 rounded p-[3px] border border-white/10 mb-[2px] flex flex-col items-center">
                  <span className="text-[4px] uppercase text-action-primary font-bold">
                    John 3:16
                  </span>
                  <span className="text-[5px] text-white font-semibold leading-normal text-center mt-[1px]">
                    &quot;For God so loved the world, that he gave his only Son...&quot;
                  </span>
                </div>
              </div>
              <span className="text-xs font-bold text-text-primary">Lower Third</span>
              <span className="text-[9px] text-text-muted mt-[2px]">
                Bottom overlay with backdrop
              </span>
            </Button>
          </div>
        </div>

        {/* Category: Font Family */}
        <div>
          <h3 className="text-xs font-bold uppercase tracking-wider text-text-muted mb-sm">
            Typography Font
          </h3>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-sm">
            {(
              [
                {
                  id: 'sans',
                  name: 'Sans-Serif',
                  fontClass: 'font-sans',
                  description: 'Clean & Modern'
                },
                {
                  id: 'serif',
                  name: 'Serif',
                  fontClass: 'font-serif',
                  description: 'Classic & Elegant'
                },
                {
                  id: 'mono',
                  name: 'Monospace',
                  fontClass: 'font-mono',
                  description: 'Typewriter Style'
                },
                {
                  id: 'outfit',
                  name: 'Outfit',
                  fontClass: 'font-outfit',
                  description: 'Rounded & Sleek'
                },
                {
                  id: 'playfair',
                  name: 'Playfair',
                  fontClass: 'font-playfair',
                  description: 'High-end Editorial'
                }
              ] as const
            ).map((f) => (
              <Button
                key={f.id}
                type="button"
                variant="ghost"
                onClick={() => updateSettings({ scriptureFont: f.id })}
                className={`flex flex-col p-xs rounded-lg border bg-background-secondary/40 hover:bg-background-secondary transition-all cursor-pointer text-center items-center h-auto ${
                  scriptureFont === f.id ? cardSelected : 'border-border-subtle'
                }`}
              >
                <span className={`text-base font-bold text-text-primary ${f.fontClass}`}>Aa</span>
                <span
                  className={`text-[10px] font-semibold text-text-primary mt-3xs ${f.fontClass}`}
                >
                  {f.name}
                </span>
                <span className="text-[8px] text-text-muted mt-[2px]">{f.description}</span>
              </Button>
            ))}
          </div>
        </div>

        {/* Category: Background */}
        <div>
          <h3 className="text-xs font-bold uppercase tracking-wider text-text-muted mb-sm">
            Background Style
          </h3>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-sm">
            {/* Theme Gradient */}
            <Button
              type="button"
              variant="ghost"
              onClick={() => updateSettings({ scriptureBackground: 'theme' })}
              className={`flex flex-col p-xs rounded-lg border bg-background-secondary/40 hover:bg-background-secondary transition-all cursor-pointer text-center items-center h-auto ${
                scriptureBackground === 'theme' ? cardSelected : 'border-border-subtle'
              }`}
            >
              <div className="w-12 h-6 rounded bg-gradient-to-r from-purple-500 via-pink-500 to-blue-500 mb-xs" />
              <span className="text-[10px] font-bold text-text-primary">Theme / Media</span>
              <span className="text-[8px] text-text-muted mt-[2px] text-center leading-tight">
                Uses active background loop
              </span>
            </Button>

            {/* Solid Black */}
            <Button
              type="button"
              variant="ghost"
              onClick={() => updateSettings({ scriptureBackground: 'black' })}
              className={`flex flex-col p-xs rounded-lg border bg-background-secondary/40 hover:bg-background-secondary transition-all cursor-pointer text-center items-center h-auto ${
                scriptureBackground === 'black' ? cardSelected : 'border-border-subtle'
              }`}
            >
              <div className="w-12 h-6 rounded bg-black border border-white/10 mb-xs" />
              <span className="text-[10px] font-bold text-text-primary">Solid Black</span>
              <span className="text-[8px] text-text-muted mt-[2px] text-center leading-tight">
                Maximum text contrast
              </span>
            </Button>

            {/* Chroma Key */}
            <Button
              type="button"
              variant="ghost"
              onClick={() => updateSettings({ scriptureBackground: 'green' })}
              className={`flex flex-col p-xs rounded-lg border bg-background-secondary/40 hover:bg-background-secondary transition-all cursor-pointer text-center items-center h-auto ${
                scriptureBackground === 'green' ? cardSelected : 'border-border-subtle'
              }`}
            >
              <div className="w-12 h-6 rounded bg-[#00ff00] mb-xs" />
              <span className="text-[10px] font-bold text-text-primary">Chroma Green</span>
              <span className="text-[8px] text-text-muted mt-[2px] text-center leading-tight">
                OBS overlay green screen
              </span>
            </Button>

            {/* Custom Color */}
            <Button
              type="button"
              variant="ghost"
              onClick={() => updateSettings({ scriptureBackground: 'custom' })}
              className={`flex flex-col p-xs rounded-lg border bg-background-secondary/40 hover:bg-background-secondary transition-all cursor-pointer text-center items-center h-auto ${
                scriptureBackground === 'custom' ? cardSelected : 'border-border-subtle'
              }`}
            >
              <div
                className="w-12 h-6 rounded mb-xs border border-white/10"
                style={{ backgroundColor: scriptureBackgroundCustomColor || '#1e293b' }}
              />
              <span className="text-[10px] font-bold text-text-primary">Custom Color</span>
              <span className="text-[8px] text-text-muted mt-[2px] text-center leading-tight">
                Choose solid color...
              </span>
            </Button>
          </div>

          {scriptureBackground === 'custom' && (
            <div className="mt-sm p-sm bg-background border border-border-subtle rounded-lg flex items-center gap-sm">
              <label className="text-[10px] font-bold uppercase tracking-wider text-text-muted">
                Pick Background Color:
              </label>
              <div className="flex items-center gap-xs">
                {/* eslint-disable-next-line no-restricted-syntax -- vrs-103: native color picker has no primitive */}
                <input
                  type="color"
                  value={scriptureBackgroundCustomColor || '#1e293b'}
                  onChange={(e) =>
                    updateSettings({ scriptureBackgroundCustomColor: e.target.value })
                  }
                  className="w-8 h-8 rounded border border-border cursor-pointer bg-transparent"
                />
                <Input
                  type="text"
                  value={scriptureBackgroundCustomColor || '#1e293b'}
                  onChange={(e) =>
                    updateSettings({ scriptureBackgroundCustomColor: e.target.value })
                  }
                  className="font-mono w-20 h-8 text-xs"
                  aria-label="Custom background color hex"
                />
              </div>
            </div>
          )}
        </div>

        {/* Category: Verse Mode */}
        <div>
          <h3 className="text-xs font-bold uppercase tracking-wider text-text-muted mb-sm">
            Verse Flow Layout
          </h3>
          <div className="grid grid-cols-2 gap-md">
            {/* Per Verse */}
            <Button
              type="button"
              variant="ghost"
              onClick={() => updateSettings({ scriptureVerseLayout: 'per-verse' })}
              className={`${cardBase} ${
                scriptureVerseLayout === 'per-verse' ? cardSelected : 'border-border-subtle'
              }`}
            >
              <div className="flex gap-2xs mb-xs">
                <div className="w-8 h-6 bg-black rounded border border-white/10 flex items-center justify-center">
                  <span className="text-[4px] text-white">v1</span>
                </div>
                <div className="w-8 h-6 bg-black rounded border border-white/10 flex items-center justify-center">
                  <span className="text-[4px] text-white">v2</span>
                </div>
                <div className="w-8 h-6 bg-black rounded border border-white/10 flex items-center justify-center">
                  <span className="text-[4px] text-white">v3</span>
                </div>
              </div>
              <span className="text-xs font-bold text-text-primary">One Verse per Slide</span>
              <span className="text-[9px] text-text-muted mt-[2px]">
                Separate slide for each verse
              </span>
            </Button>

            {/* Continuous */}
            <Button
              type="button"
              variant="ghost"
              onClick={() => updateSettings({ scriptureVerseLayout: 'continuous' })}
              className={`${cardBase} ${
                scriptureVerseLayout === 'continuous' ? cardSelected : 'border-border-subtle'
              }`}
            >
              <div className="w-12 h-6 bg-black rounded border border-white/10 flex items-center justify-center mb-xs">
                <span className="text-[4px] text-white text-center max-w-[80%] leading-none text-ellipsis overflow-hidden">
                  [1] Text [2] Text [3] Text
                </span>
              </div>
              <span className="text-xs font-bold text-text-primary">Continuous Paragraph</span>
              <span className="text-[9px] text-text-muted mt-[2px]">
                Combine selected verses onto one slide
              </span>
            </Button>
          </div>
        </div>
      </div>
    </Dialog>
  )
}
