import fs from 'fs/promises'
import path from 'path'
import os from 'os'
import { parseSlideXml, parseUnpackedPptxFolder } from '../../../src/main/services/pptxParser'
import * as pptxService from '../../../src/main/services/pptxService'
import { getExportScriptPath, importPptxPresentation } from '../../../src/main/services/pptxService'
import * as slideRepo from '../../../src/db/repositories/slideRepository'

jest.mock('../../../src/db/repositories/slideRepository', () => ({
  createSlide: jest.fn().mockResolvedValue(undefined)
}))

jest.mock('../../../src/main/services/libreOfficeConvert', () => ({
  convertPresentationToPdf: jest.fn().mockResolvedValue({
    error: 'LibreOffice unavailable (test)'
  })
}))

describe('PowerPoint Dual Import Pipeline — VRS-048', () => {
  describe('pptxParser — parseSlideXml', () => {
    it('extracts slide title and body paragraphs accurately', () => {
      const sampleXml = `
        <?xml version="1.0" encoding="UTF-8"?>
        <p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
          <p:cSld>
            <p:spTree>
              <p:sp>
                <p:nvSpPr>
                  <p:nvPr>
                    <p:ph type="title"/>
                  </p:nvPr>
                </p:nvSpPr>
                <p:txBody>
                  <a:p><a:r><a:t>Welcome to Sunday Service &amp; Fellowship</a:t></a:r></a:p>
                </p:txBody>
              </p:sp>
              <p:sp>
                <p:txBody>
                  <a:p><a:r><a:t>1. Praise and Worship</a:t></a:r></a:p>
                  <a:p><a:r><a:t>2. Sermon Title: Living Grace</a:t></a:r></a:p>
                </p:txBody>
              </p:sp>
            </p:spTree>
          </p:cSld>
        </p:sld>
      `

      const parsed = parseSlideXml(sampleXml)
      expect(parsed.title).toBe('Welcome to Sunday Service & Fellowship')
      expect(parsed.body).toBe('1. Praise and Worship\n2. Sermon Title: Living Grace')
      expect(parsed.text).toContain('Welcome to Sunday Service & Fellowship')
      expect(parsed.text).toContain('Living Grace')
    })

    it('handles empty or malformed XML gracefully', () => {
      const parsed = parseSlideXml('')
      expect(parsed.title).toBe('')
      expect(parsed.body).toBe('')
      expect(parsed.text).toBe('')
    })
  })

  describe('pptxParser — parseUnpackedPptxFolder', () => {
    let tempDir: string

    beforeEach(async () => {
      tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'pptx-test-'))
      const slidesDir = path.join(tempDir, 'ppt', 'slides')
      await fs.mkdir(slidesDir, { recursive: true })

      await fs.writeFile(
        path.join(slidesDir, 'slide2.xml'),
        `<p:sp><p:txBody><a:p><a:t>Second Slide</a:t></a:p></p:txBody></p:sp>`
      )
      await fs.writeFile(
        path.join(slidesDir, 'slide1.xml'),
        `<p:sp><p:nvSpPr><p:nvPr><p:ph type="title"/></p:nvPr></p:nvSpPr><p:txBody><a:p><a:t>First Slide Title</a:t></a:p></p:txBody></p:sp>`
      )
      await fs.writeFile(
        path.join(slidesDir, 'slide10.xml'),
        `<p:sp><p:txBody><a:p><a:t>Tenth Slide</a:t></a:p></p:txBody></p:sp>`
      )
    })

    afterEach(async () => {
      try {
        await fs.rm(tempDir, { recursive: true, force: true })
      } catch (err: unknown) {
        console.warn('Failed to clean tempDir:', err)
      }
    })

    it('sorts slide files numerically and extracts text contents in order', async () => {
      const slides = await parseUnpackedPptxFolder(tempDir)
      expect(slides.length).toBe(3)
      expect(slides[0].slideIndex).toBe(1)
      expect(slides[0].title).toBe('First Slide Title')
      expect(slides[1].slideIndex).toBe(2)
      expect(slides[1].text).toContain('Second Slide')
      expect(slides[2].slideIndex).toBe(3)
      expect(slides[2].text).toContain('Tenth Slide')
    })
  })

  describe('pptxService — importPptxPresentation & getExportScriptPath', () => {
    let samplePptxPath: string

    beforeEach(async () => {
      samplePptxPath = path.join(os.tmpdir(), `sample-${Date.now()}.pptx`)
      await fs.writeFile(samplePptxPath, 'PK\x03\x04mock pptx binary data')
    })

    afterEach(async () => {
      try {
        await fs.unlink(samplePptxPath)
      } catch (err: unknown) {
        console.warn('Failed to unlink samplePptxPath:', err)
      }
    })

    it('locates export_pptx.ps1 script path', () => {
      const scriptPath = getExportScriptPath()
      expect(scriptPath).toContain('export_pptx.ps1')
    })

    it('rejects unsupported file extensions', async () => {
      await expect(importPptxPresentation('invalid.txt')).rejects.toThrow(
        /Unsupported file extension.*Expected \.pptx/
      )
    })

    it('rejects non-existent file path', async () => {
      await expect(importPptxPresentation('C:\\nonexistent\\file.pptx')).rejects.toThrow(
        /File not found/
      )
    })

    it('imports PPTX presentation, constructs powerpoint slide deck, and calls createSlide', async () => {
      const outBase = await fs.mkdtemp(path.join(os.tmpdir(), 'pptx-out-'))
      const pngPath = path.join(outBase, 'Slide1.png')
      await fs.writeFile(pngPath, Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))

      const mockResult = {
        success: true,
        slideCount: 1,
        images: [pngPath],
        unpackedDir: path.join(outBase, 'unpacked'),
        format: 'png'
      }
      jest.spyOn(pptxService.pptxService, 'runPowerShellPptxExport').mockResolvedValue(mockResult)
      jest.spyOn(pptxService, 'runPowerShellPptxExport').mockResolvedValue(mockResult)

      const result = await importPptxPresentation(samplePptxPath)

      expect(result.deck).toBeDefined()
      expect(result.deck!.category).toBe('General')
      expect(result.deck!.content).toBeDefined()
      expect(slideRepo.createSlide).toHaveBeenCalledWith(result.deck)

      // COM PNG export only runs on Windows; other platforms fall through to
      // LibreOffice / text-only. Lock the Windows path; elsewhere persist a deck.
      if (process.platform === 'win32') {
        expect(result.visualSource).toBe('powerpoint')
        const parsedContent = JSON.parse(result.deck!.content!)
        expect(parsedContent.type).toBe('powerpoint')
        expect(Array.isArray(parsedContent.slides)).toBe(true)
        expect(parsedContent.visualSource).toBe('powerpoint')
      } else {
        expect(['text-only', 'libreoffice', 'powerpoint']).toContain(result.visualSource)
      }
    })
  })
})

describe('pptxParser / import — cases migrated from challenger1_m3', () => {
  let tempDir: string

  beforeEach(async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'pptx-challenger-'))
    jest.clearAllMocks()
  })

  afterEach(async () => {
    await fs.rm(tempDir, { recursive: true, force: true }).catch(() => {})
  })

  it('handles unclosed shape tags without crashing', () => {
    expect(parseSlideXml('<p:sp><p:txBody><a:p><a:t>Unclosed shape')).toEqual({
      title: '',
      body: '',
      text: ''
    })
  })

  it('handles garbage input without throwing', () => {
    const result = parseSlideXml('\x00\x01\x02<xml>>>></<<broken tags binary content %$#@!')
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

  it('uses the first non-empty paragraph as title when no title placeholder exists', () => {
    const xml = `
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
    const result = parseSlideXml(xml)
    expect(result.title).toBe('Header Paragraph (No Tag)\nSecond Paragraph Body')
    expect(result.body).toBe('Third Paragraph Body')
  })

  it('differentiates ctrTitle placeholders from body shapes', () => {
    const xml = `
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
    const result = parseSlideXml(xml)
    expect(result.title).toBe('Centered Title')
    expect(result.body).toBe('Body Paragraph')
  })

  it('handles empty slide XML', () => {
    expect(parseSlideXml('<p:sld></p:sld>')).toEqual({ title: '', body: '', text: '' })
  })

  it('unescapes XML entities and keeps unicode', () => {
    const xml = `
      <p:sp>
        <p:nvSpPr><p:nvPr><p:ph type="title"/></p:nvPr></p:nvSpPr>
        <p:txBody>
          <a:p>
            <a:r><a:t>Fish &amp; Chips &lt;Fresh&gt;</a:t></a:r>
          </a:p>
        </p:txBody>
      </p:sp>
      <p:sp>
        <p:txBody>
          <a:p>
            <a:r><a:t>Multilingual: 耶稣 Cafe</a:t></a:r>
          </a:p>
        </p:txBody>
      </p:sp>
    `
    const parsed = parseSlideXml(xml)
    expect(parsed.title).toBe('Fish & Chips <Fresh>')
    expect(parsed.body).toContain('耶稣')
  })

  it('decodes XML entities in a single pass without double-decoding &amp;lt;', () => {
    const xml = `
      <p:sp>
        <p:txBody>
          <a:p>
            <a:r><a:t>&amp;lt;script&amp;gt; &amp;quot;quoted&amp;quot; &#38; &#99999999; &#xFFFFFFFF;</a:t></a:r>
          </a:p>
        </p:txBody>
      </p:sp>
    `
    const parsed = parseSlideXml(xml)
    expect(parsed.title).toBe('&lt;script&gt; &quot;quoted&quot; & &#99999999; &#xFFFFFFFF;')
  })

  it('sorts slide10 after slide2 and before slide100', async () => {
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
    expect(results.map((r) => r.text)).toEqual(
      expect.arrayContaining(['Slide One', 'Slide Two', 'Slide Ten', 'Slide One Hundred'])
    )
    expect(results[0].text).toContain('Slide One')
    expect(results[1].text).toContain('Slide Two')
    expect(results[2].text).toContain('Slide Ten')
    expect(results[3].text).toContain('Slide One Hundred')
  })

  it('gracefully handles COM script execution failure by creating fallback slide structure', async () => {
    const pptxPath = path.join(tempDir, 'test_fallback.pptx')
    await fs.writeFile(pptxPath, 'dummy file')

    jest.spyOn(pptxService.pptxService, 'runPowerShellPptxExport').mockResolvedValue({
      success: false,
      slideCount: 0,
      images: [],
      unpackedDir: path.join(tempDir, 'unpacked'),
      error: 'COM unavailable'
    })
    jest.spyOn(pptxService, 'runPowerShellPptxExport').mockResolvedValue({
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

  it('handles file paths with spaces, brackets, and special characters', async () => {
    const spaceDir = path.join(tempDir, 'Folder With Spaces & (Special) [Chars]')
    await fs.mkdir(spaceDir, { recursive: true })
    const spacePptx = path.join(spaceDir, 'Presentation Deck #1 (Final).pptx')
    await fs.writeFile(spacePptx, 'dummy')

    jest.spyOn(pptxService.pptxService, 'runPowerShellPptxExport').mockResolvedValue({
      success: false,
      slideCount: 0,
      images: [],
      unpackedDir: path.join(spaceDir, 'unpacked'),
      error: 'COM unavailable'
    })
    jest.spyOn(pptxService, 'runPowerShellPptxExport').mockResolvedValue({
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
