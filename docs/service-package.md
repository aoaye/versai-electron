# Portable services, version 1

A `.versai` file carries one prepared service revision. Existing JSON plans still open and save through the project handlers. Packaging is an explicit export to a separate file. Legacy plans require no migration. A backup or managed catalogue cannot be opened through this reader.

## Wire format

The [schema](../src/shared/servicePackage.ts) defines all accepted fields. The [reader](../src/main/servicePackage/container.ts) accepts a regular file with these bytes in order.

1. Eight ASCII bytes `VERSAI01`.
2. Unsigned 32-bit big-endian manifest length.
3. The 32 raw bytes of the SHA-256 digest of the manifest.
4. UTF-8 manifest JSON with no BOM or whitespace outside strings. It must round trip unchanged through JSON.parse and JSON.stringify. Duplicate keys fail this test.
5. The asset payloads in manifest order, each exactly its declared size. No padding, paths, links, compression or trailing data.

The whole file is capped at 32 GiB, each asset at 8 GiB, the manifest at 8 MiB, and each of the cue and asset lists at 4,096 entries. Inspection checks the exact total and streams the payloads through a 512 KiB buffer before any extraction. On copy, recheck digests before publishing the local cache. Generate filenames from validated lowercase digest and extension only. Checksums detect corruption. They do not authenticate the publisher, prove a licence, or validate the media codec.

## Ownership and rights

Use UUIDs for plan, revision, optional parent, source, source revision, occurrence and slide identities. Retain UUIDs across exports of the same revision. Map legacy identifiers consistently by resource kind and plan lineage. Duplication starts a fresh lineage. Repeated occurrences have their own IDs and may reference one source. Content bytes are unique by SHA-256. Each local media reference is `asset:` followed by its digest. Equal bytes never confer access to a different tenant or resource. Keep distribution grants separate from the byte cache.

Include only reviewed presentation content. The strict manifest omits notes, credentials, device configuration, private drafts, recovery state and library rows. Visible text and media may themselves be sensitive. Review the intended audience before exporting. Reference-only cues carry a label and dependency reason, with no slide text or media. Resolve missing, restricted, unsupported and unverified dependencies explicitly. Never silently substitute a translation, font, template or song. Version 1 covers prepared plain text, basic layout and selected shapes and media. Exporters must report unsupported styling and dependencies.

## Compatibility

Readers reject unknown major versions, unknown required capabilities and unsupported fields. Later minor revisions can be read when they use only understood semantics. Preserve the original file on any incompatibility. An upgrade writes a new verified file. The reader never changes the library or Live. Importers must check current authority again before publishing any library changes.

[Conformance fixtures](../tests/unit/servicePackage/container.test.ts) exercise empty and shared-resource packages, malformed references, damage, limits, rights and compatibility.
