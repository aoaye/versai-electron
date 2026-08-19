import { sensitivityOverrides } from '../../../src/shared/retrieval/sensitivity'

describe('sensitivityOverrides', () => {
  it('maps low/normal/high to limit and semanticK without exposing cosine', () => {
    expect(sensitivityOverrides('low')).toEqual({ limit: 8, semanticK: 8 })
    expect(sensitivityOverrides('normal')).toEqual({ limit: 20, semanticK: 20 })
    expect(sensitivityOverrides('high')).toEqual({ limit: 40, semanticK: 30 })
  })
})
