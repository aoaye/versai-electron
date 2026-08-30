import React from 'react'
import { renderSlideTextContent } from './renderRichTextDocument'

/**
 * Legacy entry used by older call sites. Converts markdown-ish markers into
 * structured marks and renders inert spans — links are never interactive.
 */
export function renderStyledText(text: string): React.ReactNode {
  return renderSlideTextContent(text)
}
