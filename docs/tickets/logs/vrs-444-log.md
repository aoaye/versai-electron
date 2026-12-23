# VRS-444

## Design Review

Independent review identified Production as the sole publisher and PublicLayers as the Audience and Stream listener. Bind an operator-only begin/send/end session to one loaded destination document and invalidate on navigation, renderer loss, replacement or standby. Do not rely on window close callbacks alone. Share one bounded publisher, interrupt synchronously via the output store, distinguish pending from accepted, preserve emergency shortcuts and the existing layer expiry. Exercise stale sessions, rapid interruption, reload and independent clears. Two fresh implementation reviews including security, local gates, isolated Electron tests and green CI are required.
