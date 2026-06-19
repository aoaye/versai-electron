---
description: Frontend development guidelines for VersAI, including TypeScript, Electron, Zustand, and UI standards.
---

## FRONTEND

#### TYPESCRIPT_CODING_STANDARDS

- Enable strict mode in tsconfig.json and keep all strict checks on
- Prefer explicit types for public APIs, exported functions, and complex return values
- Use type aliases for unions/intersections and interfaces for extendable object contracts
- Avoid using any; prefer unknown when type is uncertain, then narrow safely
- Use discriminated unions for component state and async status handling
- Create shared domain types for Songs, Slides, Services, Media, Outputs, and Settings
- Use generics for reusable utilities, hooks, and table components
- Prefer readonly properties/arrays where mutation should be prevented
- Use enums sparingly; prefer string literal unions for frontend state
- Validate external data from IPC, filesystem, or imports before trusting types

#### ELECTRON_CODING_STANDARDS

- Keep Node.js APIs isolated to the main process or preload layer
- Enable contextIsolation and disable nodeIntegration in renderer windows
- Use a typed preload bridge exposing only approved APIs through window.api
- Validate all IPC messages on both renderer and main sides
- Prefer ipcMain.handle/ipcRenderer.invoke for request-response patterns
- Use event-based IPC only for streaming updates or subscriptions
- Never perform heavy CPU tasks in the renderer process
- Use worker threads or child processes for FFmpeg, indexing, or AI tasks
- Separate presentation output windows from the operator UI window
- Persist window bounds, screen assignments, and workspace state between launches

#### ZUSTAND_STATE_MANAGEMENT_STANDARDS

- Split stores by domain: uiStore, serviceStore, outputStore, mediaStore, settingsStore
- Keep actions inside stores and avoid scattering state mutations across components
- Use selectors to subscribe only to required state slices
- Memoize derived selectors when expensive
- Persist only essential user state such as settings and recent files
- Do not store temporary form input globally unless multiple components need it
- Use immutable updates or immer middleware for nested state changes
- Keep renderer-only UI state separate from persisted project data
- Normalize collections by id for songs, slides, and media where appropriate
- Reset transient state cleanly when switching services/projects

#### COMPONENT_ARCHITECTURE_STANDARDS

- Keep components small and single-purpose
- Separate smart/container components from presentational UI components
- Co-locate component files with related styles, tests, and stories when useful
- Prefer composition over deeply nested prop chains
- Extract repeated UI into reusable primitives such as Panel, Toolbar, Modal, SplitPane
- Use controlled components for forms unless uncontrolled is clearly simpler
- Keep business logic in hooks or services, not inside JSX blocks
- Name components by responsibility, not by visual styling
- Avoid components exceeding one major responsibility or excessive line count
- Document complex reusable components with prop examples

#### ACCESSIBILITY_STANDARDS

- Use semantic HTML elements before div-based alternatives
- Ensure all interactive controls are keyboard accessible
- Maintain visible focus states for buttons, inputs, and menus
- Add aria-labels or aria-labelledby where text labels are absent
- Use sufficient contrast ratios in dark mode interfaces
- Support full keyboard operation for service flow navigation and quick actions
- Use logical tab order across the workspace
- Announce async actions and errors to screen readers when relevant
- Respect reduced-motion preferences for animations
- Use descriptive labels for output routing and settings controls

#### FORM_HANDLING_STANDARDS

- Use React Hook Form for non-trivial forms
- Use Zod schemas for validation and type inference
- Validate on blur or submit depending on form complexity
- Show inline actionable error messages near fields
- Preserve unsaved changes warnings for editors
- Use sensible defaults for song, slide, and settings forms
- Debounce autosave in editors where appropriate
- Disable submit buttons during pending async operations
- Keep forms resilient to accidental refresh or navigation
- Support keyboard submission and escape-to-close behavior in dialogs

#### ROUTING_NAVIGATION_STANDARDS

- Use client-side routing only where multiple app screens truly need routes
- Keep the main workspace route lightweight and fast to load
- Use modal routes or overlay states for editors when beneficial
- Persist last active panel/tab when returning to workspace
- Guard destructive navigation when unsaved changes exist
- Use predictable URL/state structure if deep-linking projects later
- Avoid unnecessary nested routes in desktop applications
- Keep navigation labels domain-specific and clear for volunteers
- Lazy-load rarely used settings or admin screens
- Ensure navigation state restores cleanly after crash recovery

#### PERFORMANCE_STANDARDS

- Measure before optimizing and profile frequently rendered components
- Virtualize long song/media lists using react-window or similar tools
- Debounce search inputs and filesystem watchers
- Preload likely next slides/media during live operation
- Avoid large object recreation inside render paths
- Use requestAnimationFrame for visual timeline updates
- Batch non-urgent state updates where possible
- Dispose listeners, intervals, and subscriptions on unmount
- Compress and cache thumbnails for media libraries
- Keep startup path minimal; defer non-essential initialization

#### ERROR_HANDLING_STANDARDS

- Use React error boundaries around major workspace regions
- Fail gracefully with recovery actions instead of blank screens
- Show human-readable error messages for volunteers
- Log detailed technical errors separately for diagnostics
- Wrap async UI actions in try/catch with user feedback
- Handle missing media files with relink workflows
- Detect unavailable displays and offer reassignment
- Protect against corrupted project files with safe fallback loading
- Confirm destructive actions such as delete or clear flow
- Preserve session recovery data after crashes

#### DATA_FETCHING_STANDARDS

- Centralize async data access in services or hooks
- Cache frequently used reads such as songs and settings
- Use optimistic updates only where rollback is safe
- Cancel stale requests when search terms change
- Distinguish loading, empty, success, and error states clearly
- Retry transient failures selectively, not blindly
- Avoid duplicate requests from multiple mounted components
- Preload likely-needed data for active service workflows
- Use background refresh only when it does not disrupt live use
- Keep offline-first behavior as the default assumption
