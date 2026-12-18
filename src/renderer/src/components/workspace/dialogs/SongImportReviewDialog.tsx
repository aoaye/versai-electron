import React from 'react'
import { Button, Dialog } from '../../ui'
import type {
  ImportCapabilityReport,
  ImportedSong,
  ImportReportItem
} from '../../../../../shared/songModel'

export interface SongImportReviewDialogProps {
  isOpen: boolean
  onClose: () => void
  onConfirm: () => void
  reports: ImportCapabilityReport[]
  songs: ImportedSong[]
  problems: string[]
  progress: number | null
}

function ReportSection({
  label,
  items
}: {
  label: string
  items: ImportReportItem[]
}): React.ReactElement | null {
  if (!items.length) return null
  return (
    <details>
      <summary className="cursor-pointer font-medium">
        {label} ({items.length})
      </summary>
      <ul className="pl-4 text-text-secondary">
        {items.map((item, index) => (
          <li key={index}>
            {item.field}
            {item.reason && ' — ' + item.reason}
            {item.line != null && ' (line ' + item.line + ')'}
          </li>
        ))}
      </ul>
    </details>
  )
}

export const SongImportReviewDialog: React.FC<SongImportReviewDialogProps> = ({
  isOpen,
  onClose,
  onConfirm,
  reports,
  songs,
  problems,
  progress
}) => {
  const saving = progress !== null
  const count = songs.length
  const label = count === 1 ? '1 song' : count + ' songs'
  return (
    <Dialog
      isOpen={isOpen}
      onClose={onClose}
      title={count ? 'Review import' : 'Import issues'}
      size="lg"
      footer={
        <div className="flex items-center gap-sm w-full">
          {saving && (
            <span role="status" className="text-xs">
              Saving {progress} of {count}
            </span>
          )}
          <Button className="ml-auto" variant="secondary" onClick={onClose}>
            {saving ? 'Stop after this song' : count ? 'Cancel' : 'Close'}
          </Button>
          {!!count && !saving && (
            <Button variant="primary" onClick={onConfirm}>
              Import {label}
            </Button>
          )}
        </div>
      }
    >
      <div className="flex flex-col gap-md text-xs leading-relaxed break-words">
        {!!count && (
          <p>
            {label} will be added to your library as new entries. Existing songs with the same title
            will stay in place.
          </p>
        )}
        {!!problems.length && (
          <div role="alert" className="rounded-md border border-border-subtle p-sm">
            <h3 className="font-semibold">Could not import</h3>
            <ul className="text-text-secondary">
              {problems.map((problem, index) => (
                <li key={index}>{problem}</li>
              ))}
            </ul>
          </div>
        )}
        {reports.map((report, index) => (
          <section key={index} className="border-b border-border-subtle pb-xs">
            <h3 className="font-medium">{report.sourceFileName}</h3>
            <ReportSection
              label="Will be left out"
              items={[...report.unsupported, ...report.discarded]}
            />
            <ReportSection label="Converted" items={report.normalized} />
            <ReportSection label="Kept" items={report.retained} />
          </section>
        ))}
        <ul className="divide-y divide-border-subtle">
          {songs.map((song, index) => (
            <li key={index} className="py-xs">
              <details open={count === 1}>
                <summary className="cursor-pointer font-semibold">
                  {song.title}
                  {song.artist && ' · ' + song.artist}
                </summary>
                <p className="whitespace-pre-line text-text-secondary mt-xs">
                  {song.projectedLyrics || 'No lyrics'}
                </p>
              </details>
            </li>
          ))}
        </ul>
      </div>
    </Dialog>
  )
}
