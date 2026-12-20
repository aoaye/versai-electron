import type { PersistedSongStructure } from '../../../../shared/songModel/types'
import { buildProjectionSlidesFromStructure } from '../../../../shared/songModel/projectionSlides'
import { useDeferredValue, useMemo } from 'react'
import { useSettingsStore } from '../../stores/settingsStore'
import { parseLyricsIntoSections } from '../../utils/lyricsParser'
import {
  defaultDisplayTemplateAssignments,
  normaliseDisplayTemplates,
  resolveDisplayTemplate
} from '../../../../shared/displayTemplates'
import { getPresentationFontClass } from '../../utils/outputBranding'
import { splitSectionForTarget } from '../../../../shared/lyricPages'
import { SlideStageContent } from './SlideStageContent'

export function SongSlidePreview({
  lyrics,
  structure
}: {
  lyrics: string
  structure?: PersistedSongStructure
}): React.JSX.Element {
  const text = useDeferredValue(lyrics)
  const templates = useSettingsStore((s) => s.displayTemplates)
  const assignments = useSettingsStore((s) => s.displayTemplateAssignments)
  const limit = useSettingsStore((s) => s.outputs?.audience.maxLinesPerSlide)
  const font = useSettingsStore((s) => s.defaultPresentationFont)
  const template = useMemo(
    () =>
      resolveDisplayTemplate({
        templates: templates ?? normaliseDisplayTemplates(undefined),
        assignments: assignments ?? defaultDisplayTemplateAssignments(),
        outputId: 'audience',
        contentType: 'song'
      }),
    [templates, assignments]
  )
  const pages = useMemo(
    () =>
      (
        (structure &&
          buildProjectionSlidesFromStructure(structure, 'preview')?.map((slide) => ({
            label: 'Slide',
            content: slide.text ?? ''
          }))) ??
        parseLyricsIntoSections(text)
      ).flatMap((section) =>
        splitSectionForTarget(section.content, limit ?? template.splitRules?.linesPerSlide).map(
          (body) => ({ body, label: section.label })
        )
      ),
    [text, limit, template, structure]
  )
  const bg = template.background
  return (
    <aside
      aria-label="Song slide preview"
      className="min-w-0 overflow-auto border-l border-border-subtle bg-background-secondary p-3"
    >
      <h3 className="text-sm font-semibold">Slide preview</h3>
      {!pages.length && (
        <p className="mt-2 text-xs text-text-secondary">Enter lyrics to preview the slides.</p>
      )}
      <div className="grid grid-cols-2 gap-3">
        {pages.map(({ label, body }, i) => (
          <figure key={i} className="min-w-0" style={{ contentVisibility: 'auto' }}>
            <figcaption className="my-1 truncate text-xs text-text-secondary">
              {i + 1} · {label}
            </figcaption>
            <div
              className="relative aspect-video overflow-hidden rounded text-white [container-type:size]"
              style={{
                backgroundColor:
                  bg.mode === 'custom' ? bg.color : bg.mode === 'green' ? '#00ff00' : '#000'
              }}
            >
              <SlideStageContent
                compact
                template={template}
                fontClass={getPresentationFontClass(font ?? 'sans')}
                slide={{ id: String(i), text: body, generatedContentType: 'song' }}
                text={body}
              />
            </div>
          </figure>
        ))}
      </div>
    </aside>
  )
}
