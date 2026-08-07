import { renderStyledText } from '../../src/renderer/src/utils/slideText'
import React from 'react'

describe('renderStyledText', () => {
  it('strips bold markers into strong nodes', () => {
    const nodes = renderStyledText('**FROM FAITH TO FAITH**') as React.ReactElement[]
    const strong = (nodes as React.ReactNode[]).find(
      (n) => React.isValidElement(n) && n.type === 'strong'
    ) as React.ReactElement | undefined
    expect(strong).toBeDefined()
    expect(strong?.props.children).toBe('FROM FAITH TO FAITH')
  })

  it('parses markdown links with query-like URLs', () => {
    const nodes = renderStyledText(
      '[Romans 1:17](https://bibleapi.example.org/Romans%201:17%20kjv)'
    ) as React.ReactNode[]
    const link = nodes.find((n) => React.isValidElement(n) && n.type === 'a') as
      | React.ReactElement
      | undefined
    expect(link).toBeDefined()
    expect(link?.props.children).toBe('Romans 1:17')
    expect(link?.props.href).toContain('bibleapi.example.org')
  })
})
