import fs from 'fs/promises'
import { existsSync } from 'fs'
import path from 'path'

export interface ParsedSlideText {
  slideIndex: number
  title: string
  body: string
  text: string
}

/**
 * Parses a single PowerPoint slide XML content string and extracts text frames.
 */
export function parseSlideXml(xmlContent: string): { title: string; body: string; text: string } {
  if (!xmlContent) {
    return { title: '', body: '', text: '' }
  }

  const shapeRegex = /<p:sp\b[\s\S]*?<\/p:sp>/gi
  const shapes: string[] = []
  let match: RegExpExecArray | null

  while ((match = shapeRegex.exec(xmlContent)) !== null) {
    shapes.push(match[0])
  }

  let title = ''
  const bodyParagraphs: string[] = []

  for (const shape of shapes) {
    const isTitle =
      /<p:ph\b[^>]*\btype=["'](?:title|ctrTitle)["']/i.test(shape) ||
      /<p:nvSpPr\b[\s\S]*?\btitle\b/i.test(shape)

    const paragraphRegex = /<a:p\b[\s\S]*?<\/a:p>/gi
    const paragraphs: string[] = []
    let pMatch: RegExpExecArray | null

    while ((pMatch = paragraphRegex.exec(shape)) !== null) {
      const pXml = pMatch[0]
      const textRunRegex = /<a:t\b[^>]*>([\s\S]*?)<\/a:t>/gi
      let tMatch: RegExpExecArray | null
      let pText = ''
      while ((tMatch = textRunRegex.exec(pXml)) !== null) {
        pText += tMatch[1]
      }
      const cleaned = pText
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&amp;/g, '&')
        .replace(/&quot;/g, '"')
        .replace(/&apos;/g, "'")
        .trim()
      if (cleaned) {
        paragraphs.push(cleaned)
      }
    }

    if (paragraphs.length > 0) {
      const shapeText = paragraphs.join('\n')
      if (isTitle && !title) {
        title = shapeText
      } else {
        bodyParagraphs.push(shapeText)
      }
    }
  }

  // If no title was explicitly tagged with placeholder type, use first paragraph block as title
  if (!title && bodyParagraphs.length > 0) {
    title = bodyParagraphs.shift() || ''
  }

  const body = bodyParagraphs.join('\n\n')
  const fullText = [title, body].filter(Boolean).join('\n\n')

  return {
    title,
    body,
    text: fullText
  }
}

/**
 * Parses all slide XML files inside an unpacked PPTX directory structure.
 * Looks in <unpackedDir>/ppt/slides/slide*.xml
 */
export async function parseUnpackedPptxFolder(unpackedDir: string): Promise<ParsedSlideText[]> {
  const slidesDir = path.join(unpackedDir, 'ppt', 'slides')
  if (!existsSync(slidesDir)) {
    return []
  }

  try {
    const files = await fs.readdir(slidesDir)
    const slideFiles = files.filter((f) => /^slide\d+\.xml$/i.test(f))

    // Sort numerically: slide1.xml, slide2.xml, slide10.xml
    slideFiles.sort((a, b) => {
      const numA = parseInt(a.replace(/\D/g, ''), 10) || 0
      const numB = parseInt(b.replace(/\D/g, ''), 10) || 0
      return numA - numB
    })

    const results: ParsedSlideText[] = []

    for (let i = 0; i < slideFiles.length; i++) {
      const fileName = slideFiles[i]
      const xmlPath = path.join(slidesDir, fileName)
      try {
        const xmlContent = await fs.readFile(xmlPath, 'utf-8')
        const parsed = parseSlideXml(xmlContent)
        results.push({
          slideIndex: i + 1,
          ...parsed
        })
      } catch (err) {
        console.error(`Failed to read slide XML ${fileName}:`, err)
        results.push({
          slideIndex: i + 1,
          title: `Slide ${i + 1}`,
          body: '',
          text: `Slide ${i + 1}`
        })
      }
    }

    return results
  } catch (err) {
    console.error('Failed to read unpacked slides directory:', err)
    return []
  }
}
