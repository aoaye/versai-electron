import { importPowerPoint, importOdp } from '../../src/main/presentationImport'
import { dialog } from 'electron'
import { createSlide } from '../../src/db/repositories/slideRepository'

jest.mock('electron', () => ({
  dialog: {
    showOpenDialog: jest.fn()
  },
  app: {
    getPath: jest.fn(() => 'mockUserData')
  }
}))

jest.mock('fs/promises', () => ({
  mkdir: jest.fn(),
  writeFile: jest.fn()
}))

const mockZipText: Record<string, string> = {
  'ppt/presentation.xml': `
    <p:sldIdLst>
      <p:sldId id="256" r:id="rId2"/>
      <p:sldId id="257" r:id="rId3"/>
    </p:sldIdLst>
  `,
  'ppt/_rels/presentation.xml.rels': `
    <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide1.xml"/>
    <Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide2.xml"/>
  `,
  'ppt/slides/slide1.xml': `
    <p:sp>
      <p:txBody>
        <a:p>
          <a:r>
            <a:rPr lang="en-US" b="1">
              <a:hlinkClick r:id="rIdLink"/>
            </a:rPr>
            <a:t>Google</a:t>
          </a:r>
        </a:p>
      </p:txBody>
    </p:sp>
  `,
  'ppt/slides/_rels/slide1.xml.rels': `
    <Relationship Id="rIdLink" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="https://google.com"/>
    <Relationship Id="rIdNote" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/notesSlide" Target="../notesSlides/notesSlide1.xml"/>
  `,
  'ppt/notesSlides/notesSlide1.xml': `
    <a:p>
      <a:t>Presenter note content</a:t>
    </a:p>
  `,
  'ppt/slides/slide2.xml': `
    <p:sp>
      <p:txBody>
        <a:p>
          <a:r>
            <a:rPr i="1"/>
            <a:t>Italic Text &amp; More</a:t>
          </a:r>
        </a:p>
      </p:txBody>
    </p:sp>
    <p:pic>
      <p:blipFill>
        <a:blip r:embed="rIdImg"/>
      </p:blipFill>
    </p:pic>
  `,
  'ppt/slides/_rels/slide2.xml.rels': `
    <Relationship Id="rIdImg" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/image1.png"/>
  `,
  'content.xml': `
    <office:automatic-styles>
      <style:style style:name="T1" style:family="text">
        <style:text-properties fo:font-weight="bold"/>
      </style:style>
    </office:automatic-styles>
    <draw:page draw:name="page1">
      <draw:frame>
        <text:p>
          <text:span text:style-name="T1">Bold ODP text</text:span>
        </text:p>
      </draw:frame>
      <presentation:notes>
        <text:p>ODP presenter note</text:p>
      </presentation:notes>
    </draw:page>
  `
}

const mockZipGetEntry = jest.fn((filePath: string) => {
  if (filePath === 'ppt/media/image1.png' || filePath === 'Pictures/image1.png') {
    return {
      entryName: filePath,
      getData: jest.fn(() => Buffer.from('mockImageBuffer'))
    }
  }
  if (mockZipText[filePath] !== undefined) {
    return {
      entryName: filePath,
      getData: jest.fn(() => Buffer.from(mockZipText[filePath]))
    }
  }
  return null
})

jest.mock('adm-zip', () => {
  return jest.fn().mockImplementation(() => {
    return {
      readAsText: jest.fn((filePath: string) => mockZipText[filePath] || ''),
      getEntry: mockZipGetEntry,
      getEntries: jest.fn(() => [])
    }
  })
})

jest.mock('../../src/db/repositories/slideRepository', () => ({
  createSlide: jest.fn(() => Promise.resolve())
}))

describe('presentationImport', () => {
  beforeEach(() => {
    jest.clearAllMocks()
  })

  it('correctly parses PPTX slide order, bold formatting, hyperlinks, notes, and image layouts', async () => {
    ;(dialog.showOpenDialog as jest.Mock).mockResolvedValue({
      canceled: false,
      filePaths: ['/test/path/presentation.pptx']
    })

    const mockCreateSlide = createSlide as jest.Mock

    const res = await importPowerPoint()
    expect(res.success).toBe(true)
    expect(res.data).toBeDefined()
    expect(mockCreateSlide).toHaveBeenCalled()

    const savedDeck = mockCreateSlide.mock.calls[0][0]
    expect(savedDeck.title).toBe('presentation')

    const content = JSON.parse(savedDeck.content)
    expect(content.type).toBe('powerpoint')
    expect(content.importType).toBe('pptx')
    expect(content.slides.length).toBe(2)

    // Slide 1: Bold and link
    expect(content.slides[0].text).toBe('**[Google](https://google.com)**')
    expect(content.slides[0].layout).toBe('text-only')
    expect(content.slides[0].notes).toBe('Presenter note content')

    // Slide 2: Italic and image (split-vertical)
    expect(content.slides[1].text).toBe('*Italic Text & More*')
    expect(content.slides[1].layout).toBe('split-vertical')
    expect(content.slides[1].imagePath).toContain('image1.png')
  })

  it('correctly parses ODP presentations, automatic styles, and presenter notes', async () => {
    ;(dialog.showOpenDialog as jest.Mock).mockResolvedValue({
      canceled: false,
      filePaths: ['/test/path/presentation.odp']
    })

    const mockCreateSlide = createSlide as jest.Mock

    const res = await importOdp()
    expect(res.success).toBe(true)
    expect(res.data).toBeDefined()

    const savedDeck = mockCreateSlide.mock.calls[0][0]
    expect(savedDeck.title).toBe('presentation')

    const content = JSON.parse(savedDeck.content)
    expect(content.importType).toBe('odp')
    expect(content.slides.length).toBe(1)
    expect(content.slides[0].text).toBe('**Bold ODP text**')
    expect(content.slides[0].notes).toBe('ODP presenter note')
  })
})
