import {
  importPowerPoint,
  importOdp,
  parsePowerPointFromPath
} from '../../src/main/presentationImport'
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
      <p:spPr>
        <a:xfrm>
          <a:off x="1219200" y="685800"/>
          <a:ext cx="6096000" cy="3429000"/>
        </a:xfrm>
      </p:spPr>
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
      <p:spPr>
        <a:xfrm>
          <a:off x="1219200" y="685800"/>
          <a:ext cx="6096000" cy="3429000"/>
        </a:xfrm>
      </p:spPr>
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
      <p:spPr>
        <a:xfrm>
          <a:off x="2438400" y="1371600"/>
          <a:ext cx="3048000" cy="1714500"/>
        </a:xfrm>
      </p:spPr>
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
      <draw:frame svg:x="2.8cm" svg:y="1.575cm" svg:width="14cm" svg:height="7.875cm">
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
    expect(content.slides[0].elements).toBeDefined()
    expect(content.slides[0].elements.length).toBe(1)
    expect(content.slides[0].elements[0].type).toBe('text')
    expect(content.slides[0].elements[0].x).toBeCloseTo(10)
    expect(content.slides[0].elements[0].y).toBeCloseTo(10)

    // Slide 2: Italic and image (split-vertical)
    expect(content.slides[1].text).toBe('*Italic Text & More*')
    expect(content.slides[1].layout).toBe('split-vertical')
    expect(content.slides[1].imagePath).toContain('_el2.png')
    expect(content.slides[1].elements).toBeDefined()
    expect(content.slides[1].elements.length).toBe(2)
    expect(content.slides[1].elements[0].type).toBe('text')
    expect(content.slides[1].elements[1].type).toBe('image')
    expect(content.slides[1].elements[1].x).toBeCloseTo(20)
    expect(content.slides[1].elements[1].y).toBeCloseTo(20)
  })

  it('parses attribute-heavy PPTX shapes and recovers text without xfrm', async () => {
    const originalSlide1 = mockZipText['ppt/slides/slide1.xml']
    const originalSlide2 = mockZipText['ppt/slides/slide2.xml']
    try {
      mockZipText['ppt/slides/slide1.xml'] = `
        <p:sp nvDbId="1">
          <p:txBody>
            <a:p>
              <a:r>
                <a:t xml:space="preserve">NoTransformText</a:t>
              </a:r>
            </a:p>
          </p:txBody>
        </p:sp>
      `
      mockZipText['ppt/slides/slide2.xml'] = `
        <p:sp nvDbId="2">
          <p:spPr>
            <a:xfrm rot="0">
              <a:off y="685800" x="1219200"/>
              <a:ext cy="3429000" cx="6096000"/>
            </a:xfrm>
          </p:spPr>
          <p:txBody>
            <a:p>
              <a:r>
                <a:t>Reordered Attrs</a:t>
              </a:r>
            </a:p>
          </p:txBody>
        </p:sp>
      `

      const parsed = await parsePowerPointFromPath('/tmp/agenda-deck.pptx', {
        deckId: 'agenda-test',
        persistAssetsDir: 'mockUserData/agenda_temp'
      })

      expect(createSlide).not.toHaveBeenCalled()
      expect(parsed.slides).toHaveLength(2)
      expect(parsed.slides[0].text).toContain('NoTransformText')
      expect(parsed.slides[0].elements?.[0]?.type).toBe('text')
      expect(parsed.slides[1].text).toContain('Reordered Attrs')
      expect(parsed.slides[1].elements?.[0]?.x).toBeCloseTo(10)
    } finally {
      mockZipText['ppt/slides/slide1.xml'] = originalSlide1
      mockZipText['ppt/slides/slide2.xml'] = originalSlide2
    }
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
    expect(content.slides[0].elements).toBeDefined()
    expect(content.slides[0].elements.length).toBe(1)
    expect(content.slides[0].elements[0].type).toBe('text')
    expect(content.slides[0].elements[0].x).toBeCloseTo(10)
    expect(content.slides[0].elements[0].y).toBeCloseTo(10)
  })

  it('extracts text from draw:custom-shape elements in ODP presentations (refinement 68)', async () => {
    const originalContentXml = mockZipText['content.xml']
    try {
      mockZipText['content.xml'] = `
        <office:document-content>
          <office:automatic-styles>
            <style:style style:name="P1" style:family="paragraph">
              <style:text-properties fo:font-size="24pt" fo:color="#ffffff" />
            </style:style>
          </office:automatic-styles>
          <office:body>
            <office:presentation>
              <draw:page draw:name="Slide 1">
                <draw:custom-shape svg:x="2.8cm" svg:y="3.15cm" svg:width="14cm" svg:height="3.15cm">
                  <text:p text:style-name="P1">Custom Shape Heading</text:p>
                </draw:custom-shape>
                <presentation:notes>
                  <draw:custom-shape svg:x="1cm" svg:y="1cm" svg:width="10cm" svg:height="2cm">
                    <text:p>Ignore note shape</text:p>
                  </draw:custom-shape>
                </presentation:notes>
              </draw:page>
            </office:presentation>
          </office:body>
        </office:document-content>
      `
      ;(dialog.showOpenDialog as jest.Mock).mockResolvedValue({
        canceled: false,
        filePaths: ['/test/path/custom-shape.odp']
      })

      const mockCreateSlide = createSlide as jest.Mock
      mockCreateSlide.mockClear()

      const res = await importOdp()
      expect(res.success).toBe(true)

      const savedDeck = mockCreateSlide.mock.calls[0][0]
      const content = JSON.parse(savedDeck.content)
      expect(content.slides).toHaveLength(1)
      expect(content.slides[0].text).toBe('Custom Shape Heading')
      expect(content.slides[0].elements).toHaveLength(1)
      expect(content.slides[0].elements[0].type).toBe('text')
      expect(content.slides[0].elements[0].x).toBeCloseTo(10)
      expect(content.slides[0].elements[0].y).toBeCloseTo(20)
      // 24pt on 28cm (793.7pt) ODP width scales to ~58 in 1920px reference units.
      expect(content.slides[0].elements[0].fontSize).toBe(58)
    } finally {
      mockZipText['content.xml'] = originalContentXml
    }
  })

  it('handles notes with attributes, self-closing shapes, and 3-digit hex contrast guard', async () => {
    const originalContentXml = mockZipText['content.xml']
    try {
      mockZipText['content.xml'] = `
        <office:document-content>
          <office:automatic-styles>
            <style:style style:name="Pdark" style:family="paragraph">
              <style:text-properties fo:color="#000" />
            </style:style>
          </office:automatic-styles>
          <office:body>
            <office:presentation>
              <draw:page draw:name="Slide 1">
                <draw:rect svg:x="0cm" svg:y="0cm" svg:width="2cm" svg:height="2cm" />
                <draw:rect svg:x="2.8cm" svg:y="3.15cm" svg:width="14cm" svg:height="3.15cm">
                  <text:p text:style-name="Pdark">Visible dark text</text:p>
                </draw:rect>
                <presentation:notes draw:style-name="dp2">
                  <draw:frame svg:x="1cm" svg:y="1cm" svg:width="10cm" svg:height="2cm">
                    <text:p>Hidden attributed note</text:p>
                  </draw:frame>
                </presentation:notes>
              </draw:page>
            </office:presentation>
          </office:body>
        </office:document-content>
      `
      ;(dialog.showOpenDialog as jest.Mock).mockResolvedValue({
        canceled: false,
        filePaths: ['/test/path/notes-attrs.odp']
      })

      const mockCreateSlide = createSlide as jest.Mock
      mockCreateSlide.mockClear()

      const res = await importOdp()
      expect(res.success).toBe(true)

      const savedDeck = mockCreateSlide.mock.calls[0][0]
      const content = JSON.parse(savedDeck.content)
      expect(content.slides).toHaveLength(1)
      expect(content.slides[0].text).toBe('Visible dark text')
      expect(content.slides[0].notes).toBe('Hidden attributed note')
      expect(content.slides[0].elements).toHaveLength(1)
      expect(content.slides[0].backgroundType).toBe('color')
      expect(content.slides[0].backgroundColor).toBe('#ffffff')
    } finally {
      mockZipText['content.xml'] = originalContentXml
    }
  })
})
