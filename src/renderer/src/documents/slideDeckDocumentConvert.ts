/**
 * Convert imported slide deck to editable native format (VRS-200 / refinement 69).
 * Preserves positioned elements without duplicating text, and prefers creating an
 * editable copy so the original imported presentation stays intact.
 */

import type { ProjectSlide, SlideInfo } from '../../../shared/types'
import {
  migrateNativeDeckDocument,
  serializeNativeDeckEnvelope
} from '../../../shared/slideDocuments'
import type { DocumentSessionId } from '../../../shared/documentSession'
import { useDocumentWorkspaceStore } from '../stores/documentWorkspaceStore'
import { useSlideStore } from '../stores/slideStore'
import { deckUpdatedAtMs } from './slideDeckDocumentAdapter'
import { openSlideDeckDocumentFromLibrary } from './slideDeckDocumentActions'
import { persistDeck } from './slideDeckDocumentSave'

export interface SlideDeckConvertToast {
  (message: string, variant: 'success' | 'danger'): void
}

export interface EditableCopyPayloadResult {
  payload: string
  editableElementCount: number
  flattenedOnly: boolean
}

export function editableCopyConfirmMessage(title: string): string {
  return `Create an editable copy of "${title}"? The original presentation will remain unchanged so you can keep presenting it as designed.`
}

export function buildEditableCopyPayload(deck: SlideInfo): EditableCopyPayloadResult {
  const parsed = JSON.parse(deck.content || '{}') as {
    slides?: ProjectSlide[]
    loop?: boolean
  }

  let editableElementCount = 0
  let visualSlideCount = 0
  let nativeSlides: ProjectSlide[] = []

  if (parsed.slides) {
    nativeSlides = parsed.slides.map((s: ProjectSlide) => {
      const elements = Array.isArray(s.elements) ? s.elements : []
      const hasElements = elements.length > 0
      const hasTextOrShape =
        elements.some((e) => e.type === 'text' && Boolean(e.text?.trim())) ||
        elements.some((e) => e.type === 'shape') ||
        (!hasElements && Boolean(s.text?.trim()))
      const hasVisual = Boolean(
        s.backgroundImage || s.imagePath || elements.some((e) => e.type === 'image')
      )

      if (hasTextOrShape) editableElementCount += hasElements ? elements.length : 1
      if (hasVisual) visualSlideCount += 1

      const visualPath = s.backgroundImage || s.imagePath
      return {
        ...s,
        // Avoid duplicate lettering: migrateSlide adds a LEGACY_FLAT_GROUP element
        // for s.text whenever s.elements is non-empty.
        text: hasElements ? '' : s.text || '',
        backgroundType: s.backgroundType ?? (visualPath ? ('image' as const) : 'color'),
        backgroundImage: s.backgroundImage ?? (hasElements ? undefined : s.imagePath),
        backgroundColor: s.backgroundColor || '#000000',
        textColor: s.textColor || '#ffffff',
        elements: hasElements ? elements : undefined
      }
    })
  } else if (Array.isArray(parsed)) {
    nativeSlides = parsed as ProjectSlide[]
    editableElementCount = nativeSlides.length
  }

  const payload = serializeNativeDeckEnvelope(
    migrateNativeDeckDocument(nativeSlides),
    parsed.loop !== undefined ? parsed.loop : true
  )

  return {
    payload,
    editableElementCount,
    flattenedOnly: visualSlideCount > 0 && editableElementCount === 0
  }
}

export async function createEditableSlideDeckCopy(
  deck: SlideInfo,
  options: { toast: SlideDeckConvertToast; openCopy?: boolean }
): Promise<SlideInfo | null> {
  try {
    const { payload, flattenedOnly } = buildEditableCopyPayload(deck)
    if (flattenedOnly) {
      options.toast(
        `"${deck.title}" contains flattened slide images only, so embedded text cannot be converted into editable objects.`,
        'danger'
      )
      return null
    }
    const copyTitle = `${deck.title} (Editable Copy)`
    const created = await useSlideStore.getState().createSlideDeck(copyTitle, payload)
    if (!created) {
      options.toast('Could not create editable copy', 'danger')
      return null
    }
    options.toast(
      `Created editable copy "${created.title}". Original presentation is unchanged.`,
      'success'
    )
    if (options.openCopy !== false) {
      await openSlideDeckDocumentFromLibrary(created)
    }
    return created
  } catch (e) {
    console.error(e)
    options.toast('Failed to create editable copy', 'danger')
    return null
  }
}

export async function convertSlideDeckToNative(
  deck: SlideInfo,
  options: { sessionId?: DocumentSessionId | null; toast: SlideDeckConvertToast }
): Promise<boolean> {
  try {
    const { payload } = buildEditableCopyPayload(deck)
    const targetSessionId =
      options.sessionId ??
      Object.values(useDocumentWorkspaceStore.getState().sessions).find(
        (session) => session?.kind === 'slide-deck' && session.resourceRef?.resourceId === deck.id
      )?.id ??
      null
    const updated = await persistDeck(
      deck.id,
      deckUpdatedAtMs(deck),
      payload,
      options.toast,
      targetSessionId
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
