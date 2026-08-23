import {
  isDegradedSecondaryStatus,
  secondaryStatusFromResolutionKind,
  slidesHaveDegradedAlignment
} from '../../../src/shared/scriptureAlignment'
import type { ProjectSlide } from '../../../src/shared/types'

describe('scriptureAlignment', () => {
  it('maps resolution kinds to secondary status', () => {
    expect(secondaryStatusFromResolutionKind('ONE_TO_ONE')).toBe('aligned')
    expect(secondaryStatusFromResolutionKind('OMITTED')).toBe('omitted')
    expect(secondaryStatusFromResolutionKind('MERGED')).toBe('merged')
    expect(secondaryStatusFromResolutionKind('SPLIT')).toBe('split')
    expect(secondaryStatusFromResolutionKind(null)).toBe('missing')
  })

  it('detects degraded alignment on slides', () => {
    const slides: ProjectSlide[] = [
      {
        id: 'a',
        text: 'a',
        scripture: {
          arrangement: 'stacked',
          primary: { label: 'KJV', reference: 'John 3:16', text: 'x' },
          secondaryStatus: 'omitted'
        }
      }
    ]
    expect(slidesHaveDegradedAlignment(slides)).toBe(true)
    expect(isDegradedSecondaryStatus('aligned')).toBe(false)
  })
})
