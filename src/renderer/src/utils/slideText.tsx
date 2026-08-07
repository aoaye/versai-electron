import React from 'react'

/** Shared markdown-ish styling for slide text (Preview, Live, Audience). */
export function renderStyledText(text: string): React.ReactNode {
  const tokens = text.split(
    /(\*\*\*[\s\S]*?\*\*\*|\*\*[\s\S]*?\*\*|\*[\s\S]*?\*|\[[^\]]+\]\([^)]+\))/g
  )
  return tokens.map((token, idx) => {
    if (token.startsWith('***') && token.endsWith('***') && token.length >= 6) {
      return (
        <strong key={idx} className="font-bold italic">
          {token.slice(3, -3)}
        </strong>
      )
    }
    if (token.startsWith('**') && token.endsWith('**') && token.length >= 4) {
      return (
        <strong key={idx} className="font-bold">
          {token.slice(2, -2)}
        </strong>
      )
    }
    if (token.startsWith('*') && token.endsWith('*') && token.length >= 2) {
      return (
        <em key={idx} className="italic">
          {token.slice(1, -1)}
        </em>
      )
    }
    if (token.startsWith('[') && token.includes('](')) {
      const match = /\[([^\]]+)\]\(([^)]+)\)/.exec(token)
      if (match) {
        return (
          <a
            key={idx}
            href={match[2]}
            target="_blank"
            rel="noopener noreferrer"
            className="underline hover:opacity-85"
            style={{ color: 'inherit' }}
            onClick={(e) => e.stopPropagation()}
          >
            {match[1]}
          </a>
        )
      }
    }
    return <React.Fragment key={idx}>{token}</React.Fragment>
  })
}
