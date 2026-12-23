# VRS-435

## Design Review

Independent review approved one ticket. SettingsHub.tsx 281–293 composes Appearance (62,139), General (144,161,185), Media (231,250,281) and Outputs (502,598). Compose SettingsFieldLabel and SegmentedControl as SettingsSegmentedField in SettingsSectionChrome. Leave the global primitive, palette cards, switches, row IDs, descriptions, callbacks and custom ratio inputs alone. Verify narrow wrapping, accessible names, disabled state and keyboard operation with component tests, Electron navigation at default and Large/Spacious scales, build and standard gates. The PresentationSection reference is stale.
