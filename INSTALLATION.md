# Installation Guide - Desktop Printer App

## Requirements

- **Node.js** 18+ 
- **npm** ose **yarn**
- **Windows** 10+ (për Windows build)

---

## Development Setup

### 1. Install Dependencies

```bash
cd desktop-printer-app
npm install
```

### 2. Development Mode

```bash
npm run dev
```

Kjo do të startojë:
- Electron main process
- Vite dev server për React UI (port 3001)

---

## Build

### Build për Development

```bash
npm run build
```

Kjo do të krijojë:
- `dist/main/` - Electron main process
- `dist/renderer/` - React UI build

### Package për Production

```bash
# Windows
npm run package:win

# macOS
npm run package:mac

# Linux
npm run package:linux
```

Output do të jetë në `release/` folder:
- Windows: `.exe` installer
- macOS: `.dmg` file
- Linux: `.AppImage` file

---

## Configuration

### First Run

1. Hap desktop app
2. Shko te **Settings** tab
3. Konfiguro:
   - **Backend URL** - `https://your-backend-url.com/api/v1`
   - **API Key** - JWT token ose API key
   - **Printer Path** - `network://192.168.1.100:9100` ose `usb://path`
   - **Sync Interval** - 30 sekonda (default)

### Printer Path Formats

**Network Printer:**
```
network://192.168.1.100:9100
tcp://192.168.1.100:9100
```

**USB Printer:**
```
usb://path/to/printer
```

---

## Troubleshooting

### Printer nuk printon

1. Kontrollo printer path në Settings
2. Testo printer me "Test Print" button
3. Kontrollo logs për errors

### Backend nuk lidhet

1. Kontrollo Backend URL në Settings
2. Testo lidhjen me "Testo Lidhjen" button
3. Kontrollo API key

### Offline Mode

- Desktop app funksionon offline
- Print jobs ruhen në lokal
- Sinkronizohen kur lidhja rikthehet

---

## Auto Start me Windows

1. Shko te Settings
2. Aktivizo "Auto start me Windows"
3. Ruaj settings
4. Restart app

---

## System Tray

- Desktop app minimizohet në system tray
- Kliko në tray icon për të hapur app
- Right-click për menu

---

## Logs

- Logs shfaqen në **Logs** tab
- Completed jobs ruhen për historik
- Mund të fshihen me "Fshi të gjitha" button

