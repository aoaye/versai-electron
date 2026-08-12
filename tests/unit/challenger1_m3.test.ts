import fs from 'fs/promises'
import path from 'path'
import os from 'os'
import { parseSlideXml, parseUnpackedPptxFolder } from '../../src/main/services/pptxParser'
import * as pptxServiceMod from '../../src/main/services/pptxService'
import { importPptxPresentation, getExportScriptPath } from '../../src/main/services/pptxService'
import * as slideRepo from '../../src/db/repositories/slideRepository'

jest.mock('../../src/db/repositories/slideRepository', () => ({
  createSlide: jest.fn().mockResolvedValue(undefined)
}))

describe('Challenger 1 M3 — Adversarial Stress Testing (VRS-048)', () => {
  let tempDir: string

  beforeEach(async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'pptx-challenger-'))
    jest.clearAllMocks()
  })

  afterEach(async () => {
    try {
      await fs.rm(tempDir, { recursive: true, force: true })
    } catch {
      // Ignore cleanup error
    }
  })

  describe('1. Corrupt XML Shapes & Garbage Input', () => {
    it('handles completely unclosed <p:sp> tags without crashing', () => {
      const corruptXml = `<p:sp><p:txBody><a:p><a:t>Unclosed shape`
      const result = parseSlideXml(corruptXml)
      expect(result).toEqual({ title: '', body: '', text: '' })
    })

    it('handles garbage/binary string input without throwing', () => {
      const garbageXml = `\x00\x01\x02<xml>>>></<<broken tags binary content %$#@!`
      const result = parseSlideXml(garbageXml)
      expect(result.title).toBeDefined()
      expect(result.body).toBeDefined()
    })

    it('handles nested corrupt shapes and empty <a:t> elements', () => {
      const xml = `
        <p:sp>
          <p:txBody>
            <a:p><a:r><a:t></a:t></a:r></a:p>
            <a:p><a:r><a:t>   </a:t></a:r></a:p>
            <a:p><a:r><a:t>Valid Text</a:t></a:r></a:p>
          </p:txBody>
        </p:sp>
      `
      const result = parseSlideXml(xml)
      expect(result.title).toBe('Valid Text')
      expect(result.body).toBe('')
      expect(result.text).toBe('Valid Text')
    })
  })

  describe('2. Missing Title Tags & Fallback Title Logic', () => {
    it('falls back to using the first paragraph as title when no title placeholder tag exists', () => {
      const xmlWithoutTitleTag = `
        <p:sp>
          <p:txBody>
            <a:p><a:r><a:t>Header Paragraph (No Tag)</a:t></a:r></a:p>
            <a:p><a:r><a:t>Second Paragraph Body</a:t></a:r></a:p>
          </p:txBody>
        </p:sp>
        <p:sp>
          <p:txBody>
            <a:p><a:r><a:t>Third Paragraph Body</a:t></a:r></a:p>
          </p:txBody>
        </p:sp>
      `
      const result = parseSlideXml(xmlWithoutTitleTag)
      expect(result.title).toBe('Header Paragraph (No Tag)\nSecond Paragraph Body')
      expect(result.body).toBe('Third Paragraph Body')
      expect(result.text).toBe(
        'Header Paragraph (No Tag)\nSecond Paragraph Body\n\nThird Paragraph Body'
      )
    })

    it('differentiates ctrTitle and title placeholders from body shapes', () => {
      const xmlWithCtrTitle = `
        <p:sp>
          <p:nvSpPr><p:nvPr><p:ph type="ctrTitle"/></p:nvPr></p:nvSpPr>
          <p:txBody>
            <a:p><a:r><a:t>Centered Title</a:t></a:r></a:p>
          </p:txBody>
        </p:sp>
        <p:sp>
          <p:txBody>
            <a:p><a:r><a:t>Body Paragraph</a:t></a:r></a:p>
          </p:txBody>
        </p:sp>
      `
      const result = parseSlideXml(xmlWithCtrTitle)
      expect(result.title).toBe('Centered Title')
      expect(result.body).toBe('Body Paragraph')
    })

    it('handles slides with empty text elements gracefully', () => {
      const emptyXml = `<p:sld></p:sld>`
      const result = parseSlideXml(emptyXml)
      expect(result.title).toBe('')
      expect(result.body).toBe('')
      expect(result.text).toBe('')
    })
  })

  describe('3. PowerPoint COM Unavailable Fallback', () => {
    it('gracefully handles COM script execution failure by creating fallback slide structure', async () => {
      const pptxPath = path.join(tempDir, 'test_fallback.pptx')
      await fs.writeFile(pptxPath, 'dummy file')

      jest.spyOn(pptxServiceMod.pptxService, 'runPowerShellPptxExport').mockResolvedValue({
        success: false,
        slideCount: 0,
        images: [],
        unpackedDir: path.join(tempDir, 'unpacked'),
        error: 'COM unavailable'
      })
      jest.spyOn(pptxServiceMod, 'runPowerShellPptxExport').mockResolvedValue({
        success: false,
        slideCount: 0,
        images: [],
        unpackedDir: path.join(tempDir, 'unpacked'),
        error: 'COM unavailable'
      })

      const result = await importPptxPresentation(pptxPath)

      expect(result).toBeDefined()
      expect(result.title).toBe('test_fallback')
      expect(result.deck).toBeDefined()
      expect(result.visualSource).toBe('text-only')

      const content = JSON.parse(result.deck!.content!)
      expect(content.type).toBe('powerpoint')
      expect(content.slides.length).toBe(1)
      expect(content.slides[0].title).toBe('Slide 1')
      expect(content.slides[0].layout).toBe('text-only')
      expect(content.slides[0].backgroundType).toBe('color')
      expect(slideRepo.createSlide).toHaveBeenCalledWith(result.deck)
    }, 15000)

    it('correctly resolves PowerPoint export script path', () => {
      const scriptPath = getExportScriptPath()
      expect(scriptPath).toBeDefined()
      expect(scriptPath.endsWith('export_pptx.ps1')).toBe(true)
    })
  })

  describe('4. Path Spaces and Special File Names', () => {
    it('handles file paths with spaces, brackets, and special characters', async () => {
      const spaceDir = path.join(tempDir, 'Folder With Spaces & (Special) [Chars]')
      await fs.mkdir(spaceDir, { recursive: true })
      const spacePptx = path.join(spaceDir, 'Presentation Deck #1 (Final).pptx')
      await fs.writeFile(spacePptx, 'dummy')

      jest.spyOn(pptxServiceMod.pptxService, 'runPowerShellPptxExport').mockResolvedValue({
        success: false,
        slideCount: 0,
        images: [],
        unpackedDir: path.join(spaceDir, 'unpacked'),
        error: 'COM unavailable'
      })
      jest.spyOn(pptxServiceMod, 'runPowerShellPptxExport').mockResolvedValue({
        success: false,
        slideCount: 0,
        images: [],
        unpackedDir: path.join(spaceDir, 'unpacked'),
        error: 'COM unavailable'
      })

      const result = await importPptxPresentation(spacePptx)
      expect(result.title).toBe('Presentation Deck #1 (Final)')
      expect(result.deck).toBeDefined()

      const content = JSON.parse(result.deck!.content!)
      expect(content.sourceFile).toBe(spacePptx)
    }, 15000)
  })

  describe('5. Special Characters, Entities & Multi-Language Slide Text', () => {
    it('correctly unescapes XML entities and handles Unicode/Emoji characters', () => {
      const xmlWithEntities = `
        <p:sp>
          <p:nvSpPr><p:nvPr><p:ph type="title"/></p:nvPr></p:nvSpPr>
          <p:txBody>
            <a:p>
              <a:r><a:t>Fish &amp; Chips &lt;Fresh&gt; &quot;Special&quot; &apos;Daily&apos;</a:t></a:r>
            </a:p>
          </p:txBody>
        </p:sp>
        <p:sp>
          <p:txBody>
            <a:p>
              <a:r><a:t>Multilingual: 🎉 耶稣 😇 Welcome Cafe &amp; Rest (Café) ∑(x² + y²)</a:t></a:r>
            </a:p>
          </p:txBody>
        </p:sp>
      `

      const parsed = parseSlideXml(xmlWithEntities)
      expect(parsed.title).toBe(`Fish & Chips <Fresh> "Special" 'Daily'`)
      expect(parsed.body).toContain('🎉 耶稣 😇 Welcome Cafe & Rest (Café) ∑(x² + y²)')
    })

    it('correctly orders slides when file names have numbers like slide1.xml, slide2.xml, slide10.xml, slide100.xml', async () => {
      const slidesDir = path.join(tempDir, 'ppt', 'slides')
      await fs.mkdir(slidesDir, { recursive: true })

      await fs.writeFile(
        path.join(slidesDir, 'slide10.xml'),
        `<p:sp><p:txBody><a:p><a:t>Slide Ten</a:t></a:p></p:txBody></p:sp>`
      )
      await fs.writeFile(
        path.join(slidesDir, 'slide2.xml'),
        `<p:sp><p:txBody><a:p><a:t>Slide Two</a:t></a:p></p:txBody></p:sp>`
      )
      await fs.writeFile(
        path.join(slidesDir, 'slide1.xml'),
        `<p:sp><p:txBody><a:p><a:t>Slide One</a:t></a:p></p:txBody></p:sp>`
      )
      await fs.writeFile(
        path.join(slidesDir, 'slide100.xml'),
        `<p:sp><p:txBody><a:p><a:t>Slide One Hundred</a:t></a:p></p:txBody></p:sp>`
      )

      const results = await parseUnpackedPptxFolder(tempDir)
      expect(results.length).toBe(4)
      expect(results[0].text).toContain('Slide One')
      expect(results[1].text).toContain('Slide Two')
      expect(results[2].text).toContain('Slide Ten')
      expect(results[3].text).toContain('Slide One Hundred')
    })
  })
})
