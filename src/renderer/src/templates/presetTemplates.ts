import type { ProjectItem, ProjectSlide, ServiceTemplate } from '../../../shared/types'
import type {
  DisplayTemplate,
  DisplayTemplateAssignments
} from '../../../shared/displayTemplates/types'
import {
  fitGeneratedPlainTextSlidesWithDisplayFit,
  withGeneratedRoleContent
} from '../utils/generatedPlainTextSlidesWithDisplayFit'
import type { PresentationFontId } from '../utils/outputBranding'

export const PRESET_TEMPLATES: ServiceTemplate[] = [
  {
    id: 'blank',
    name: 'Blank',
    description: 'Create a clean, empty presentation agenda.',
    items: []
  },
  {
    id: 'full-church-service',
    name: 'Full Church Service',
    description:
      'Standard liturgical template with worship sets, scripture, announcements, and sermon.',
    items: [
      {
        title: 'Welcome / Call to Worship',
        type: 'other',
        slides: ['Welcome to Worship\n\nWe are glad you are here!']
      },
      {
        title: 'Opening Hymn',
        type: 'song',
        slides: ['Opening Hymn\n\nVerse 1 text...', 'Chorus\n\nChorus text...']
      },
      {
        title: 'Opening Prayer',
        type: 'other',
        slides: ['Opening Prayer\n\nLet us prepare our hearts for worship.']
      },
      {
        title: 'Worship Set',
        type: 'song',
        slides: ['Worship Song\n\nVerse 1 text...', 'Chorus\n\nChorus text...']
      },
      {
        title: 'Announcements',
        type: 'presentation',
        slides: ['Weekly Announcements\n\n- Upcoming Events\n- Community News']
      },
      {
        title: 'Scripture Reading',
        type: 'scripture',
        slides: ['Scripture Reading\n\n[Book Chapter:Verse]\n\n"Enter passage text here..."']
      },
      {
        title: 'Sermon',
        type: 'presentation',
        slides: ['Sermon Title\n\nSermon Notes and Key Points']
      },
      {
        title: 'Response Song',
        type: 'song',
        slides: ['Closing Hymn\n\nVerse 1 text...', 'Chorus\n\nChorus text...']
      },
      {
        title: 'Closing Prayer & Benediction',
        type: 'other',
        slides: ['Benediction\n\nGo in peace to love and serve the Lord.']
      }
    ]
  },
  {
    id: 'worship-session',
    name: 'Worship Session',
    description: 'A template focused entirely on music worship sets.',
    items: [
      {
        title: 'Opening Prayer',
        type: 'other',
        slides: ['Opening Prayer\n\nPreparing our hearts for worship.']
      },
      {
        title: 'Praise Song 1',
        type: 'song',
        slides: ['Praise Song 1\n\nVerse 1 text...', 'Chorus\n\nChorus text...']
      },
      {
        title: 'Praise Song 2',
        type: 'song',
        slides: ['Praise Song 2\n\nVerse 1 text...', 'Chorus\n\nChorus text...']
      },
      {
        title: 'Worship Song 3',
        type: 'song',
        slides: ['Worship Song 3\n\nVerse 1 text...', 'Chorus\n\nChorus text...']
      },
      {
        title: 'Worship Song 4',
        type: 'song',
        slides: ['Worship Song 4\n\nVerse 1 text...', 'Chorus\n\nChorus text...']
      },
      {
        title: 'Closing Prayer',
        type: 'other',
        slides: ['Closing Prayer\n\nDismissal and final blessings.']
      }
    ]
  },
  {
    id: 'sermon-teaching',
    name: 'Sermon/Teaching',
    description: 'Designed for teaching sessions, classes, or sermon-only presentations.',
    items: [
      {
        title: 'Welcome & Scripture',
        type: 'scripture',
        slides: ["Scripture Reading\n\nRead and reflect on God's word."]
      },
      {
        title: 'Opening Prayer',
        type: 'other',
        slides: ['Opening Prayer\n\nInviting wisdom and guidance.']
      },
      {
        title: 'Sermon / Presentation',
        type: 'presentation',
        slides: ['Presentation Title\n\nKey details and teachings...']
      },
      {
        title: 'Closing Prayer',
        type: 'other',
        slides: ['Closing Prayer\n\nFinal thoughts and dismissal.']
      }
    ]
  },
  {
    id: 'media-announcement',
    name: 'Media/Announcement',
    description: 'Ideal for announcement loops and media preshows.',
    items: [
      {
        title: 'Welcome Slide',
        type: 'presentation',
        slides: ['Welcome to VersAI\n\nPreshow slides starting soon.']
      },
      {
        title: 'Announcement Loop',
        type: 'presentation',
        slides: ['Weekly Announcements\n\nSlide 1 details...', 'Slide 2 details...']
      },
      {
        title: 'Media Presentation',
        type: 'presentation',
        slides: ['Special Presentation\n\nFeaturing media showcase.']
      },
      { title: 'Outro Slide', type: 'other', slides: ['Thank You\n\nHave a blessed week!'] }
    ]
  }
]

export function expandServiceTemplate(
  template: ServiceTemplate,
  now: number = Date.now()
): { items: ProjectItem[]; slidesByItemId: Record<string, ProjectSlide[]> } {
  const items: ProjectItem[] = []
  const slidesByItemId: Record<string, ProjectSlide[]> = {}
  template.items.forEach((itemSpec, idx) => {
    const itemId = `${itemSpec.type}-${now}-${idx}`
    items.push({
      id: itemId,
      title: itemSpec.title,
      type: itemSpec.type,
      ...(itemSpec.type === 'scripture' && itemSpec.scriptureSelection
        ? { scriptureSelection: itemSpec.scriptureSelection }
        : {})
    })
    slidesByItemId[itemId] = itemSpec.slides.map((text, sIdx) => {
      const slide: ProjectSlide = {
        id: `${itemId}-${sIdx + 1}`,
        text
      }
      if (itemSpec.type === 'scripture') return slide
      return withGeneratedRoleContent(slide, {
        title: itemSpec.title,
        ...(itemSpec.type === 'other' || itemSpec.type === 'presentation' ? { caption: text } : {})
      })
    })
  })
  return { items, slidesByItemId }
}

export interface ExpandServiceTemplateFitContext {
  templates?: DisplayTemplate[]
  assignments?: DisplayTemplateAssignments
  defaultPresentationFont?: PresentationFontId | string
}

/**
 * Expand a preset then fit+paginate generated plain-text cues (song / presentation / other).
 * Scripture placeholders and media are left as-is. Authored decks are never produced here.
 */
export async function expandServiceTemplateWithDisplayFit(
  template: ServiceTemplate,
  context: ExpandServiceTemplateFitContext = {},
  now: number = Date.now()
): Promise<{ items: ProjectItem[]; slidesByItemId: Record<string, ProjectSlide[]> }> {
  const expanded = expandServiceTemplate(template, now)
  const slidesByItemId: Record<string, ProjectSlide[]> = { ...expanded.slidesByItemId }

  for (const item of expanded.items) {
    if (item.type !== 'song' && item.type !== 'presentation' && item.type !== 'other') {
      continue
    }
    const slides = slidesByItemId[item.id]
    if (!slides || slides.length === 0) continue
    slidesByItemId[item.id] = await fitGeneratedPlainTextSlidesWithDisplayFit(slides, {
      templates: context.templates,
      assignments: context.assignments,
      defaultPresentationFont: context.defaultPresentationFont,
      contentType: item.type
    })
  }

  return { items: expanded.items, slidesByItemId }
}
