import { useState } from 'react'
import { similarSongs, type AssetReview } from '../../../../../shared/libraryReview'
import { Button, useToast } from '../../ui'
import { SettingsRow } from './SettingsSectionChrome'
import { usePresentationStore } from '../../../stores/presentationStore'
import { useOutputStore } from '../../../stores/outputStore'
import { useMediaStore } from '../../../stores/mediaStore'
import { useServiceFlowStore } from '../../../stores/serviceFlowStore'
import { mediaPathsMatch } from '../../../../../shared/mediaPath'

export function LibraryReview(): React.JSX.Element {
  const [result, setResult] = useState<{ assets: AssetReview[]; songs: string[] } | null>(null)
  const [busy, setBusy] = useState(false)
  const [limit, more] = useState(25)
  const { toast } = useToast()
  async function scan(): Promise<void> {
    setBusy(true)
    try {
      const [media, songs] = await Promise.all([
        window.api.media.inspectLibrary(),
        window.api.songs.getAll()
      ])
      if (!media.data || !songs.data) throw Error()
      setResult({ assets: media.data, songs: similarSongs(songs.data) })
    } catch {
      toast('Could not inspect the library.', 'danger')
    } finally {
      setBusy(false)
    }
  }
  async function repair(row: AssetReview): Promise<void> {
    setBusy(true)
    try {
      const file = await window.api.fs.selectFile()
      if (!file.data) return
      if (
        !window.confirm(
          'Link ' + row.title + ' to ' + file.data + '? Saved plans keep their previous paths.'
        )
      )
        return
      const linked = await window.api.media.relinkItem(row.id, file.data)
      if (!linked.success) throw Error()
      await useMediaStore.getState().fetchCategoryContents()
      await scan()
    } catch {
      toast('Could not relink the file.', 'danger')
    } finally {
      setBusy(false)
    }
  }
  async function remove(row: AssetReview): Promise<void> {
    const media = useMediaStore.getState()
    const plan = useServiceFlowStore.getState()
    const presentation = usePresentationStore.getState()
    const frozen = useOutputStore.getState().frozenSnapshot
    const referenced = (path?: string): boolean => mediaPathsMatch(path, row.filePath)
    if (
      referenced(frozen?.liveBackgroundMedia) ||
      [
        ...Object.values(plan.slidesByItemId),
        presentation.liveSlides,
        presentation.transientPreviewSlides,
        frozen?.liveSlides ?? []
      ].some((slides) =>
        slides.some(
          (s) =>
            referenced(s.imagePath) ||
            referenced(s.backgroundImage) ||
            s.elements?.some(
              (e) => referenced(e.imagePath) || referenced(e.videoPath) || referenced(e.posterPath)
            )
        )
      ) ||
      [...plan.items, plan.liveItem].some(
        (i) => i && (i.libraryMediaId === row.id || referenced(i.filePath))
      ) ||
      [media.liveBackgroundMedia, media.previewBackgroundMedia].some(
        (p) => p && mediaPathsMatch(p, row.filePath)
      )
    ) {
      toast('This file is in the current plan or on an output.', 'warning')
      return
    }
    if (
      !window.confirm(
        'Remove ' +
          row.title +
          ' and its managed copy? Other saved plans may still need it. Keep a backup.'
      )
    )
      return
    setBusy(true)
    try {
      const result = await window.api.media.removeDuplicate(row.id, row.filePath, row.duplicateOf!)
      if (!result.success) throw Error()
      await media.fetchCategoryContents()
      await scan()
    } catch {
      toast('Could not remove the copy.', 'danger')
    } finally {
      setBusy(false)
    }
  }
  const issues = result?.assets.filter((a) => a.state !== 'available' || a.duplicateOf) ?? []
  const total = new Map(result?.assets.map((a) => [a.filePath, a.size ?? 0]))
  return (
    <SettingsRow id="library-review" visible>
      <div className="flex flex-col gap-sm min-w-0 [overflow-wrap:anywhere]">
        <h4 className="font-semibold">Library check and migration</h4>
        <details>
          <summary className="cursor-pointer">Moving from another presentation app?</summary>
          <ol className="list-decimal pl-5">
            <li>Keep the original files. Export a backup in Settings → Backup.</li>
            <li>
              Import JSON, text, ChordPro or OpenSong/OpenLyrics XML under Songs. Review conflicts
              before applying.
            </li>
            <li>
              Install permitted Bible files under Scripture. Drag media into the Media Browser.
            </li>
            <li>
              Check for missing files and repeated content here. Rehearse a copied service before
              switching.
            </li>
          </ol>
        </details>
        <p>
          Checks local songs and media. Comparing large files can take time. Run between services.
        </p>
        <Button size="sm" className="self-start" disabled={busy} onClick={() => void scan()}>
          {busy ? 'Checking…' : 'Check library'}
        </Button>
        {result && (
          <>
            <p role="status">
              {result.assets.length} media entries ·{' '}
              {([...total.values()].reduce((a, b) => a + b, 0) / 1048576).toFixed(1)} MiB referenced
              · {issues.length} to review
            </p>
            {issues.slice(0, limit).map((a) => (
              <div key={a.id} className="border-t border-border-subtle py-xs">
                <strong>{a.title}</strong> · {a.filePath}
                {a.duplicateOf ? (
                  <>
                    <p>Same content as {a.duplicateOf}</p>
                    {a.filePath !== a.duplicateOf && (
                      <Button
                        size="xs"
                        variant="secondary"
                        disabled={busy}
                        onClick={() => void remove(a)}
                      >
                        Remove duplicate…
                      </Button>
                    )}
                  </>
                ) : (
                  <div>
                    {a.state}{' '}
                    <Button size="xs" disabled={busy} onClick={() => void repair(a)}>
                      Relink…
                    </Button>
                  </div>
                )}
              </div>
            ))}
            <details>
              <summary className="cursor-pointer">
                Similar song titles · {result.songs.length}
              </summary>
              <p>
                Compare the versions in Songs before editing. Matching titles may be different
                works.
              </p>
              {result.songs.slice(0, limit).map((text, index) => (
                <p key={index}>{text}</p>
              ))}
            </details>
            {Math.max(result.songs.length, issues.length) > limit && (
              <Button size="sm" onClick={() => more(limit + 25)}>
                Show more
              </Button>
            )}
          </>
        )}
      </div>
    </SettingsRow>
  )
}
