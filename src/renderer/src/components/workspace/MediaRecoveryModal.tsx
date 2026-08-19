import React, { useState } from 'react'
import {
  Warning,
  FolderOpen,
  Link,
  Trash,
  X,
  ArrowsClockwise,
  CheckCircle
} from '@phosphor-icons/react'
import { MediaInfo } from '../../../../shared/types'
import { Button } from '../ui'

interface MediaRecoveryModalProps {
  isOpen: boolean
  onClose: () => void
  missingItems: MediaInfo[]
  onRelinkItem: (id: string, newPath: string) => Promise<void>
  onDeleteItem: (id: string) => Promise<void>
  onAutoRelinkFolder: () => Promise<number>
  onRefreshMissing: () => Promise<void>
}

export const MediaRecoveryModal: React.FC<MediaRecoveryModalProps> = ({
  isOpen,
  onClose,
  missingItems,
  onRelinkItem,
  onDeleteItem,
  onAutoRelinkFolder,
  onRefreshMissing
}) => {
  const [isScanning, setIsScanning] = useState(false)
  const [statusMessage, setStatusMessage] = useState<string | null>(null)

  if (!isOpen) return null

  const handleSingleRelink = async (item: MediaInfo): Promise<void> => {
    try {
      const ext = item.filePath.split('.').pop() || '*'
      const res = await window.api.fs.selectFile([
        {
          name: `${item.mediaType.toUpperCase()} File`,
          extensions: [ext, 'png', 'jpg', 'mp4', 'mov', 'mp3', 'wav']
        }
      ])
      if (res.success && res.data) {
        await onRelinkItem(item.id, res.data)
        setStatusMessage(`Successfully relinked "${item.title}"`)
        setTimeout(() => setStatusMessage(null), 3000)
      }
    } catch (err) {
      console.error('Failed to relink item:', err)
    }
  }

  const handleAutoScan = async (): Promise<void> => {
    try {
      setIsScanning(true)
      setStatusMessage(null)
      const count = await onAutoRelinkFolder()
      if (count > 0) {
        setStatusMessage(`Successfully relinked ${count} missing media file(s)!`)
      } else {
        setStatusMessage('No matching missing files were found in the selected directory.')
      }
    } catch (err) {
      console.error('Failed auto scan:', err)
      setStatusMessage('Error scanning directory.')
    } finally {
      setIsScanning(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-md select-none animate-fadeIn">
      <div className="bg-background-elevated border border-border rounded-lg shadow-xl w-full max-w-[620px] flex flex-col max-h-[85vh] overflow-hidden">
        {/* Modal Header */}
        <div className="px-lg py-md border-b border-border flex items-center justify-between bg-background-secondary/40">
          <div className="flex items-center gap-xs text-status-warning">
            <Warning size={20} weight="fill" />
            <h2 className="text-sm font-bold text-text-primary uppercase tracking-wider">
              Missing Media File Recovery ({missingItems.length})
            </h2>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={onClose}
            className="h-auto min-h-0 [&_svg]:size-[unset] p-xs text-text-muted hover:text-text-primary rounded-md hover:bg-background-secondary transition-colors cursor-pointer border-0"
            aria-label="Close"
          >
            <X size={16} />
          </Button>
        </div>

        {/* Modal Body Info & Auto Scan Toolbar */}
        <div className="p-lg border-b border-border bg-background-secondary/20 flex flex-col gap-sm">
          <p className="text-xs text-text-secondary leading-relaxed">
            The media files listed below were moved, renamed, or deleted outside VersAI. You can
            relink individual files or select a folder to automatically scan and repair missing
            references.
          </p>

          {statusMessage && (
            <div className="p-xs px-sm rounded bg-action-primary/10 border border-action-primary/30 text-action-primary text-xs flex items-center gap-xs font-semibold">
              <CheckCircle size={16} weight="fill" />
              <span>{statusMessage}</span>
            </div>
          )}

          <div className="flex items-center justify-between gap-sm pt-xs">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={handleAutoScan}
              disabled={isScanning || missingItems.length === 0}
              className="h-auto min-h-0 [&_svg]:size-[unset] px-md py-xs bg-action-primary hover:bg-action-primary-hover disabled:opacity-50 text-white rounded-md text-xs font-semibold flex items-center gap-xs cursor-pointer border-0 shadow-sm active:scale-95 transition-all"
            >
              {isScanning ? (
                <ArrowsClockwise size={14} className="animate-spin" />
              ) : (
                <FolderOpen size={14} weight="bold" />
              )}
              <span>Auto-Search Directory...</span>
            </Button>

            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={onRefreshMissing}
              className="h-auto min-h-0 [&_svg]:size-[unset] px-sm py-xs bg-background-secondary hover:bg-background border border-border text-text-primary rounded-md text-xs font-medium flex items-center gap-2xs cursor-pointer transition-colors"
              title="Rescan media library for missing files"
            >
              <ArrowsClockwise size={14} />
              <span>Re-check Files</span>
            </Button>
          </div>
        </div>

        {/* Missing File List */}
        <div className="flex-1 overflow-y-auto p-lg flex flex-col gap-sm divide-y divide-border-subtle">
          {missingItems.length === 0 ? (
            <div className="py-xl flex flex-col items-center justify-center text-center gap-xs text-text-muted">
              <CheckCircle size={32} className="text-status-success" weight="fill" />
              <span className="text-xs font-semibold text-text-primary">
                All Media Files Found!
              </span>
              <span className="text-[10px]">
                No missing or unlinked files detected in your library.
              </span>
            </div>
          ) : (
            missingItems.map((item) => (
              <div
                key={item.id}
                className="pt-sm first:pt-0 flex items-center justify-between gap-md"
              >
                <div className="flex flex-col gap-3xs flex-1 min-w-0">
                  <div className="flex items-center gap-xs">
                    <span className="text-xs font-bold text-text-primary truncate">
                      {item.title}
                    </span>
                    <span className="text-[9px] uppercase px-xs py-[1px] font-mono bg-status-warning/15 text-status-warning rounded border border-status-warning/30 font-semibold">
                      {item.mediaType}
                    </span>
                  </div>
                  <span
                    className="text-[10px] font-mono text-status-danger/90 truncate"
                    title={item.filePath}
                  >
                    Original: {item.filePath}
                  </span>
                </div>

                <div className="flex items-center gap-xs shrink-0">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => handleSingleRelink(item)}
                    className="h-auto min-h-0 [&_svg]:size-[unset] px-xs py-2xs bg-action-primary/10 hover:bg-action-primary/20 text-action-primary border border-action-primary/30 rounded text-[11px] font-semibold flex items-center gap-3xs cursor-pointer transition-colors"
                  >
                    <Link size={12} weight="bold" />
                    <span>Relink</span>
                  </Button>

                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => onDeleteItem(item.id)}
                    className="h-auto min-h-0 [&_svg]:size-[unset] p-2xs text-text-muted hover:text-status-danger hover:bg-status-danger/10 rounded transition-colors cursor-pointer border-0"
                    title="Remove reference from library"
                  >
                    <Trash size={14} />
                  </Button>
                </div>
              </div>
            ))
          )}
        </div>

        {/* Modal Footer */}
        <div className="px-lg py-xs border-t border-border bg-background-secondary/30 flex justify-end">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={onClose}
            className="h-auto min-h-0 [&_svg]:size-[unset] px-md py-2xs bg-background-secondary border border-border hover:bg-background rounded text-xs font-semibold text-text-primary cursor-pointer transition-colors"
          >
            Close
          </Button>
        </div>
      </div>
    </div>
  )
}
