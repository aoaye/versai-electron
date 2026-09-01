# NDI High Bandwidth runtime (linux/x64)

This directory holds the redistributable NDI runtime and `versai_ndi_sender` used by
production packaging (VRS-179).

## Build

```bash
# Requires scripts/ndi-benchmark/vendor/ndi-sdk (setup-sdk.sh)
make -C native/ndi-sender package-runtime
```

Binaries under `linux-x64/` are gitignored (large redistributable). CI/package steps
must run `package-runtime` before `electron-builder` on linux.

## Notices

See [NOTICE.md](./NOTICE.md).
