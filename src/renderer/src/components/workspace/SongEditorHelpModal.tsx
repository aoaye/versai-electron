import React, { useEffect, useCallback } from 'react'
import { createPortal } from 'react-dom'
import { motion, AnimatePresence } from 'framer-motion'
import { X, TextAlignLeft, Tag, Hash, ArrowsDownUp } from '@phosphor-icons/react'
import { Button } from '../ui'

interface SongEditorHelpModalProps {
  open: boolean
  onClose: () => void
}

const SECTION_TYPES = [
  {
    tag: '[verse]',
    label: 'Verse',
    color: 'text-indigo-400',
    bg: 'bg-indigo-500/10 border-indigo-500/20'
  },
  {
    tag: '[chorus]',
    label: 'Chorus',
    color: 'text-purple-400',
    bg: 'bg-purple-500/10 border-purple-500/20'
  },
  {
    tag: '[bridge]',
    label: 'Bridge',
    color: 'text-amber-400',
    bg: 'bg-amber-500/10 border-amber-500/20'
  },
  {
    tag: '[tag]',
    label: 'Tag',
    color: 'text-emerald-400',
    bg: 'bg-emerald-500/10 border-emerald-500/20'
  },
  {
    tag: '[outro]',
    label: 'Outro',
    color: 'text-slate-400',
    bg: 'bg-slate-500/10 border-slate-500/20'
  }
]

const EXAMPLE_LYRICS = `[verse]
Amazing grace how sweet the sound
That saved a wretch like me

[chorus]
My chains are gone
I've been set free

[verse]
'Twas grace that taught my heart to fear`

export const SongEditorHelpModal: React.FC<SongEditorHelpModalProps> = ({ open, onClose }) => {
  const handleKeyDown = useCallback(
    (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    },
    [onClose]
  )

  useEffect(() => {
    if (open) {
      document.addEventListener('keydown', handleKeyDown)
    }
    return () => {
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [open, handleKeyDown])

  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          key="help-modal-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.15 }}
          className="fixed inset-0 z-[9999] flex items-center justify-center p-md"
          onClick={onClose}
        >
          {/* Backdrop */}
          <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" />

          {/* Modal panel */}
          <motion.div
            key="help-modal-panel"
            role="dialog"
            aria-modal="true"
            aria-label="Lyrics Editor — How It Works"
            initial={{ opacity: 0, scale: 0.95, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 8 }}
            transition={{ duration: 0.18, ease: 'easeOut' }}
            className="relative z-10 w-full max-w-lg bg-background-elevated border border-border-subtle rounded-xl shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="flex items-center justify-between px-lg py-md border-b border-border-subtle bg-background-secondary/40">
              <div>
                <h2 className="text-sm font-bold text-text-primary">
                  Lyrics Editor — How It Works
                </h2>
                <p className="text-xs text-text-muted mt-[2px]">
                  Learn the two features that power the lyrics editor.
                </p>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={onClose}
                className="h-auto min-h-0 [&_svg]:size-[unset] p-1.5 rounded-full text-text-muted hover:text-text-primary hover:bg-background-tertiary transition-colors border-0 cursor-pointer"
                aria-label="Close help"
              >
                <X size={14} weight="bold" />
              </Button>
            </div>

            {/* Content */}
            <div className="p-lg flex flex-col gap-lg overflow-y-auto max-h-[70vh]">
              {/* Feature 1: Slide Splitting */}
              <section className="flex flex-col gap-sm">
                <div className="flex items-center gap-sm">
                  <div className="w-7 h-7 rounded-lg bg-blue-500/10 border border-blue-500/20 flex items-center justify-center shrink-0">
                    <TextAlignLeft size={14} className="text-blue-400" weight="bold" />
                  </div>
                  <h3 className="text-xs font-bold text-text-primary uppercase tracking-wider">
                    Slide Splitting
                  </h3>
                </div>
                <p className="text-xs text-text-secondary leading-relaxed">
                  Leave a <span className="font-semibold text-text-primary">blank line</span>{' '}
                  between blocks of text to split them into separate presentation slides. Each block
                  becomes one slide.
                </p>
                <pre className="text-[11px] font-mono bg-background border border-border-subtle rounded-md p-sm text-text-secondary leading-relaxed select-none">
                  {`Amazing grace how sweet the sound
That saved a wretch like me
                                    ← blank line here
I once was lost but now am found
Was blind but now I see`}
                </pre>
              </section>

              <div className="border-t border-border-subtle" />

              {/* Feature 2: Section Tags */}
              <section className="flex flex-col gap-sm">
                <div className="flex items-center gap-sm">
                  <div className="w-7 h-7 rounded-lg bg-purple-500/10 border border-purple-500/20 flex items-center justify-center shrink-0">
                    <Tag size={14} className="text-purple-400" weight="bold" />
                  </div>
                  <h3 className="text-xs font-bold text-text-primary uppercase tracking-wider">
                    Section Tags
                  </h3>
                </div>
                <p className="text-xs text-text-secondary leading-relaxed">
                  Paste a full lyric sheet into <span className="font-semibold">Bulk lyrics</span>,
                  optionally with section tags, then click{' '}
                  <span className="font-semibold">Apply lyrics</span> (or Ctrl/Cmd+Enter). Use the{' '}
                  <kbd className="px-1.5 py-0.5 bg-background border border-border rounded text-[10px] font-mono text-text-primary">
                    + Verse
                  </kbd>{' '}
                  /{' '}
                  <kbd className="px-1.5 py-0.5 bg-background border border-border rounded text-[10px] font-mono text-text-primary">
                    + Chorus
                  </kbd>{' '}
                  toolbar buttons while editing Bulk lyrics to insert markers at the caret, or
                  outside it to add structured sections below.
                </p>

                {/* Tag chips */}
                <div className="flex flex-wrap gap-xs">
                  {SECTION_TYPES.map(({ tag, label, color, bg }) => (
                    <span
                      key={tag}
                      className={`inline-flex items-center gap-1 px-sm py-[3px] rounded-md border text-[11px] font-mono font-semibold ${color} ${bg}`}
                    >
                      {tag}
                      <span className="text-text-muted font-sans font-normal text-[10px]">
                        → {label}
                      </span>
                    </span>
                  ))}
                </div>
              </section>

              <div className="border-t border-border-subtle" />

              {/* Feature 3: Auto-Numbering */}
              <section className="flex flex-col gap-sm">
                <div className="flex items-center gap-sm">
                  <div className="w-7 h-7 rounded-lg bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center shrink-0">
                    <Hash size={14} className="text-emerald-400" weight="bold" />
                  </div>
                  <h3 className="text-xs font-bold text-text-primary uppercase tracking-wider">
                    Auto-Numbering
                  </h3>
                </div>
                <p className="text-xs text-text-secondary leading-relaxed">
                  Sections are counted automatically per type. Two{' '}
                  <span className="font-mono text-text-primary">[verse]</span> tags become{' '}
                  <span className="font-semibold text-text-primary">Verse 1</span> and{' '}
                  <span className="font-semibold text-text-primary">Verse 2</span> — no manual
                  labelling needed.
                </p>
              </section>

              <div className="border-t border-border-subtle" />

              {/* Feature 4: Arrangement Display */}
              <section className="flex flex-col gap-sm">
                <div className="flex items-center gap-sm">
                  <div className="w-7 h-7 rounded-lg bg-amber-500/10 border border-amber-500/20 flex items-center justify-center shrink-0">
                    <ArrowsDownUp size={14} className="text-amber-400" weight="bold" />
                  </div>
                  <h3 className="text-xs font-bold text-text-primary uppercase tracking-wider">
                    Live Arrangement Display
                  </h3>
                </div>
                <p className="text-xs text-text-secondary leading-relaxed">
                  The pill row below the lyrics editor updates in real time as you type, showing the
                  detected structure of your song. Section tags are stripped from the presentation
                  output — they never appear on screen.
                </p>
                <div className="flex items-center gap-xs flex-wrap">
                  {[
                    { label: 'V1', color: 'bg-indigo-500/15 text-indigo-400 border-indigo-500/25' },
                    { label: 'C1', color: 'bg-purple-500/15 text-purple-400 border-purple-500/25' },
                    { label: 'V2', color: 'bg-indigo-500/15 text-indigo-400 border-indigo-500/25' },
                    { label: 'C1', color: 'bg-purple-500/15 text-purple-400 border-purple-500/25' },
                    { label: 'B1', color: 'bg-amber-500/15 text-amber-400 border-amber-500/25' }
                  ].map(({ label, color }, i) => (
                    <React.Fragment key={i}>
                      <span
                        className={`text-[10px] font-mono font-bold px-sm py-[2px] rounded border ${color}`}
                      >
                        {label}
                      </span>
                      {i < 4 && <span className="text-text-muted/50 text-[10px]">·</span>}
                    </React.Fragment>
                  ))}
                </div>
              </section>

              {/* Example */}
              <div className="border-t border-border-subtle" />
              <section className="flex flex-col gap-sm">
                <h3 className="text-xs font-bold text-text-muted uppercase tracking-wider">
                  Full Example
                </h3>
                <pre className="text-[11px] font-mono bg-background border border-border-subtle rounded-md p-sm text-text-secondary leading-relaxed select-text whitespace-pre-wrap">
                  {EXAMPLE_LYRICS}
                </pre>
              </section>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  )
}
