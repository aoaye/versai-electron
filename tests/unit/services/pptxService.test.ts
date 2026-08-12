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
      expect(result.visualSource).toBe('powerpoint')
      expect(result.deck!.category).toBe('General')
      expect(result.deck!.content).toBeDefined()

      const parsedContent = JSON.parse(result.deck!.content!)
      expect(parsedContent.type).toBe('powerpoint')
      expect(Array.isArray(parsedContent.slides)).toBe(true)
      expect(parsedContent.visualSource).toBe('powerpoint')

      expect(slideRepo.createSlide).toHaveBeenCalledWith(result.deck)
    })
  })
})
