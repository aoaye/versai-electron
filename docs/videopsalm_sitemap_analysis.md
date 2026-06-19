# VideoPsalm Codebase Sitemap

This sitemap provides an overview of the VideoPsalm application structure based on the provided binaries. It categorizes files by their functional role to help you understand the current architecture and plan your ElectronJS refactor.

## 🚀 Core Executables

The main entry points of the application.

| File             | Description                                                                                             | Electron Equivalent                                              |
| :--------------- | :------------------------------------------------------------------------------------------------------ | :--------------------------------------------------------------- |
| `VideoPsalm.exe` | The primary application executable. Manages the main UI, presentation engine, and database connections. | `main.js` (Main Process) + React/Vue Renderer                    |
| `VPImport.exe`   | A utility for importing songs, bibles, and media from external formats into the VideoPsalm database.    | Import module within the Electron app using specialized parsers. |
| `ZWToCsv.exe`    | A conversion utility (likely for ZW format to CSV). Useful for data migration.                          | Node.js script or utility module using `csv-writer`.             |

---

## 🎨 UI & Presentation (DevExpress)

VideoPsalm heavily utilizes the DevExpress WPF suite for its rich UI (ribbons, docking panels, grid views).

| Category           | Key Files                                               | Role in VideoPsalm                                                               |
| :----------------- | :------------------------------------------------------ | :------------------------------------------------------------------------------- |
| **Main Framework** | `DevExpress.Xpf.Core.*`, `DevExpress.Utils.*`           | The backbone of the WPF UI, handling themes, animations, and layout logic.       |
| **Navigation**     | `DevExpress.Xpf.Ribbon.*`, `DevExpress.Xpf.NavBar.*`    | Implements the Office-style Ribbon menu and navigation sidebar.                  |
| **Workspace**      | `DevExpress.Xpf.Docking.*`, `DevExpress.Xpf.Layout.*`   | Manages the customizable, dockable panels (e.g., Song List, Preview, Projector). |
| **Data Display**   | `DevExpress.Xpf.Grid.*`, `DevExpress.XtraGrid.*`        | Handles the display and filtering of large song and bible databases.             |
| **Editors**        | `DevExpress.Xpf.RichEdit.*`, `DevExpress.XtraEditors.*` | Used for song editing and rich text formatting for the projector output.         |

> [!TIP]
> **Electron Refactor:** Replace these with modern web components. Use **Tailwind CSS** for layout, **Lucide/FontAwesome** for icons, and **Radix UI** or **Headless UI** for complex components like Ribbons and Docking panels.

---

## 📺 Media & Rendering

Handles audio, video, and the actual projection output.

| File / Folder                | Description                                     | Role in VideoPsalm                                             |
| :--------------------------- | :---------------------------------------------- | :------------------------------------------------------------- |
| `x32/Codecs/`, `x64/Codecs/` | VLC Media Player (libvlc) binaries and plugins. | Used for high-performance video playback and codec support.    |
| `NAudio.dll`                 | A robust .NET audio library.                    | Handles audio playback, volume control, and device management. |
| `DirectShowLib-2005.dll`     | Wrapper for Windows DirectShow.                 | Used for legacy video capture and camera integration.          |
| `EVRPresenter*.dll`          | Enhanced Video Renderer plugins.                | Optimizes video rendering for the projector screen.            |

---

## 📂 Data & Persistence

How VideoPsalm stores and manages its content.

| File                     | Description                       | Role in VideoPsalm                                                        |
| :----------------------- | :-------------------------------- | :------------------------------------------------------------------------ |
| `System.Data.SQLite.dll` | SQLite database engine.           | Stores song lyrics, bible verses, and user settings in local `.db` files. |
| `DevExpress.Xpo.*`       | eXpress Persistent Objects (ORM). | Maps the database tables to C# objects for easier data handling.          |
| `Ionic.Zip.Reduced.dll`  | Zip compression library.          | Used for creating/extracting backups and song packages.                   |

---

## 📎 Office Integration

Integration with Microsoft Office for importing or presenting PowerPoint slides.

| File                             | Description                         | Role in VideoPsalm                                              |
| :------------------------------- | :---------------------------------- | :-------------------------------------------------------------- |
| `PowerPointApi.dll`              | PowerPoint Interop services.        | Allows VideoPsalm to control PowerPoint presentations directly. |
| `OfficeApi.dll`, `NetOffice.dll` | General Office automation wrappers. | Handles broader Office compatibility (Word/Excel imports).      |

---

## 🛠 Architectural Overview (For Refactoring)

### 1. The Presentation Engine

- **Current:** Uses WPF Windows and potentially `DirectX` (via DevExpress/VLC) to render text over video on a secondary monitor.
- **Electron:** Use the `BrowserWindow` API to create a secondary, frameless, always-on-top window for the projector. Render content using HTML5 Canvas or CSS-based overlays.

### 2. Database Management

- **Current:** SQLite via XPO ORM.
- **Electron:** Use `Better-SQLite3` or `Prisma` with a local SQLite database file to maintain compatibility with existing user data.

### 3. Media Playback

- **Current:** VLC (libvlc) and DirectShow.
- **Electron:** Leverage the Chromium engine's native `<video>` and `<audio>` tags. For advanced codec support, consider a Node-based VLC wrapper or `ffmpeg.wasm`.

### 4. PowerPoint Integration

- **Current:** COM Interop.
- **Electron:** This is the most complex to port. You can use `node-powershell` to control PowerPoint or a small C# sidecar process that communicates with Electron via IPC/WebSockets.
