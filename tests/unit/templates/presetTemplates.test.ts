import {
  expandServiceTemplate,
  PRESET_TEMPLATES
} from '../../../src/renderer/src/templates/presetTemplates'

describe('presetTemplates', () => {
  it('includes blank and full-church-service', () => {
    const ids = PRESET_TEMPLATES.map((t) => t.id)
    expect(ids).toContain('blank')
    expect(ids).toContain('full-church-service')
  })

  it('expandServiceTemplate builds item and slide ids from now and index', () => {
    const template = PRESET_TEMPLATES.find((t) => t.id === 'full-church-service')
    expect(template).toBeDefined()
    const { items, slidesByItemId } = expandServiceTemplate(template!, 1000)
    expect(items[0].id).toBe(`${template!.items[0].type}-1000-0`)
    expect(slidesByItemId[items[0].id][0].id).toBe(`${items[0].id}-1`)
    expect(slidesByItemId[items[0].id][0].text).toBe(template!.items[0].slides[0])
  })

  it('expandServiceTemplate yields empty maps for blank', () => {
    const blank = PRESET_TEMPLATES.find((t) => t.id === 'blank')!
    expect(expandServiceTemplate(blank, 1)).toEqual({ items: [], slidesByItemId: {} })
  })
})
