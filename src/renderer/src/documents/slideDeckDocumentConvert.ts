/**
 * Convert imported slide deck to native editable format (VRS-200).
 */

import type { ProjectSlide, SlideElement, SlideInfo } from '../../../shared/types'
import {
  migrateNativeDeckDocument,
  serializeNativeDeckEnvelope
} from '../../../shared/slideDocuments'
import type { DocumentSessionId } from '../../../shared/documentSession'
import { deckUpdatedAtMs } from './slideDeckDocumentAdapter'
import { persistDeck } from './slideDeckDocumentSave'

export interface SlideDeckConvertToast {
  (message: string, variant: 'success' | 'danger'): void
}

export async function convertSlideDeckToNative(
  deck: SlideInfo,
  options: { sessionId?: DocumentSessionId | null; toast: SlideDeckConvertToast }
): Promise<boolean> {
  try {
    const parsed = JSON.parse(deck.content || '{}') as {
      slides?: ProjectSlide[]
      loop?: boolean
    }

    let nativeSlides: ProjectSlide[] = []
    if (parsed.slides) {
      nativeSlides = parsed.slides.map((s: ProjectSlide) => {
        const { elements, ...rest } = s
        const textFromElements = elements
          ? elements
              .map((e: SlideElement) => e.text || '')
              .filter(Boolean)
              .join('\n')
          : ''
        const visualPath = s.backgroundImage || s.imagePath
        return {
          ...rest,
          text: textFromElements || s.text || '',
          layout: 'text-only' as const,
          backgroundType: visualPath ? ('image' as const) : rest.backgroundType || 'color',
          backgroundImage: visualPath || rest.backgroundImage,
          backgroundColor: rest.backgroundColor || '#000000',
          imagePath: undefined,
          textColor: rest.textColor || '#ffffff',
          elements: undefined
        }
      })
    } else if (Array.isArray(parsed)) {
      nativeSlides = parsed as ProjectSlide[]
    }

    const payload = serializeNativeDeckEnvelope(
      migrateNativeDeckDocument(nativeSlides),
      parsed.loop !== undefined ? parsed.loop : true
    )
    const updated = await persistDeck(
      deck.id,
      deckUpdatedAtMs(deck),
      payload,
      options.toast,
      options.sessionId
    )
    if (!updated) return false
    options.toast(`Converted "${deck.title}" to a native editable deck`, 'success')
    return true
  } catch (e) {
    console.error(e)
    options.toast('Failed to convert slide deck', 'danger')
    return false
  }
}
