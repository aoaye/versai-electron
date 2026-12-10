import { selectTranscriptionLanguageProfile } from '../../../src/shared/transcription/languagePolicy'

const profiles = [
  { id: 'english', languages: ['en'], autoDetect: false, mixedLanguageSets: [] },
  {
    id: 'multilingual',
    languages: ['en', 'fr', 'zh-Hans'],
    autoDetect: true,
    mixedLanguageSets: [['en', 'zh-Hans']]
  }
]

it('canonicalizes language tags and respects profile preference', () => {
  expect(
    selectTranscriptionLanguageProfile({ mode: 'fixed', language: 'EN-gb' }, profiles)
  ).toEqual({
    ok: true,
    profileId: 'english',
    spokenLanguage: { mode: 'fixed', language: 'en-GB' }
  })
  expect(selectTranscriptionLanguageProfile({ mode: 'auto' }, profiles)).toMatchObject({
    ok: true,
    profileId: 'multilingual'
  })
})

it('requires verified mixed-language coverage and respects script constraints', () => {
  expect(
    selectTranscriptionLanguageProfile({ mode: 'mixed', languages: ['en-US', 'zh-Hans'] }, profiles)
  ).toMatchObject({
    ok: true,
    profileId: 'multilingual'
  })
  for (const languages of [
    ['en', 'fr'],
    ['en', 'zh-Hant']
  ]) {
    expect(selectTranscriptionLanguageProfile({ mode: 'mixed', languages }, profiles)).toEqual({
      ok: false,
      reason: 'unsupported-language'
    })
  }
})

it('reports invalid tags and unsupported languages without falling back to English', () => {
  expect(
    selectTranscriptionLanguageProfile({ mode: 'fixed', language: 'en_US' }, profiles)
  ).toEqual({
    ok: false,
    reason: 'invalid-language'
  })
  expect(selectTranscriptionLanguageProfile({ mode: 'fixed', language: 'yo' }, profiles)).toEqual({
    ok: false,
    reason: 'unsupported-language'
  })
  expect(
    selectTranscriptionLanguageProfile({ mode: 'mixed', languages: ['en', 'en-GB'] }, profiles)
  ).toEqual({
    ok: false,
    reason: 'invalid-language'
  })
})
