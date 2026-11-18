import type { DisplayTemplate, DisplayTemplateRegionRole } from '@shared/displayTemplates'
import type { ProjectSlide } from '../../../../shared/types'
import { SlideStageContent } from '../workspace/SlideStageContent'

export type PreviewFixtureKind = 'scripture' | 'song' | 'caption' | 'presentation'

export interface TemplatePreviewFixturesProps {
  template: DisplayTemplate
  fixture: PreviewFixtureKind
  fontClass?: string
  className?: string
}

function fixtureSlide(kind: PreviewFixtureKind): {
  slide: ProjectSlide
  text: string
  isScripture: boolean
} {
  if (kind === 'scripture') {
    return {
      isScripture: true,
      text: 'John 3:16 (NIV)\n\nFor God so loved the world that he gave his one and only Son.',
      slide: {
        id: 'fixture-scripture',
        text: 'John 3:16 (NIV)\n\nFor God so loved the world that he gave his one and only Son.',
        contentKind: 'scripture',
        scripture: {
          arrangement: 'stacked',
          primary: {
            label: 'NIV',
            reference: 'John 3:16',
            text: 'For God so loved the world that he gave his one and only Son.'
          }
        },
        roleContent: {
          reference: 'John 3:16 (NIV)',
          body: 'For God so loved the world that he gave his one and only Son.'
        }
      }
    }
  }
  if (kind === 'song') {
    return {
      isScripture: false,
      text: 'Amazing Grace',
      slide: {
        id: 'fixture-song',
        text: 'Amazing grace, how sweet the sound',
        roleContent: {
          title: 'Amazing Grace',
          body: 'Amazing grace, how sweet the sound\nThat saved a wretch like me',
          section: 'Verse 1'
        }
      }
    }
  }
  if (kind === 'caption') {
    return {
      isScripture: false,
      text: 'Lower third',
      slide: {
        id: 'fixture-caption',
        text: 'Welcome',
        roleContent: {
          caption: 'Welcome to Sunday Gathering',
          speaker: 'Pastor Lee',
          title: 'Announcements'
        }
      }
    }
  }
  return {
    isScripture: false,
    text: 'Presentation',
    slide: {
      id: 'fixture-presentation',
      text: 'Vision Sunday',
      roleContent: {
        title: 'Vision Sunday',
        body: 'Where we are going together',
        custom: 'Overlay note'
      }
    }
  }
}

const ALL_ROLES: DisplayTemplateRegionRole[] = [
  'body',
  'reference',
  'title',
  'section',
  'speaker',
  'caption',
  'custom'
]

/**
 * Fixture preview through the production compositor (`SlideStageContent`).
 * Core Free.
 */
export function TemplatePreviewFixtures({
  template,
  fixture,
  fontClass = 'font-sans',
  className
}: TemplatePreviewFixturesProps): React.JSX.Element {
  const { slide, text, isScripture } = fixtureSlide(fixture)
  const rolesPresent = new Set(template.regions.map((region) => region.role))
  const missingRoles = ALL_ROLES.filter((role) => !rolesPresent.has(role))

  return (
    <div
      data-testid="template-preview-fixtures"
      data-capability-gate="none"
      className={`flex flex-col gap-2xs ${className ?? ''}`}
    >
      <div
        className="relative w-full overflow-hidden rounded border border-border bg-black"
        style={{
          aspectRatio: `${Math.max(1, template.referenceWidth)} / ${Math.max(1, template.referenceHeight)}`,
          containerType: 'inline-size'
        }}
        data-testid="template-compositor-preview"
        data-aspect-family={
          template.referenceWidth === template.referenceHeight
            ? 'square'
            : template.referenceWidth > template.referenceHeight
              ? 'landscape'
              : 'portrait'
        }
      >
        <SlideStageContent
          slide={slide}
          text={text}
          isScripture={isScripture}
          translationDisplay="primary"
          template={template}
          fontClass={fontClass}
          compact
        />
      </div>
      {template.regions.length === 0 ? (
        <p className="text-[10px] text-warning" data-testid="empty-regions-warning" role="status">
          This template has no regions.
        </p>
      ) : null}
      {missingRoles.length > 0 ? (
        <p className="text-[9px] text-text-muted" data-testid="preview-missing-roles">
          Roles not in template: {missingRoles.join(', ')}
        </p>
      ) : null}
    </div>
  )
}
