# Restaurant Printer Desktop App

Desktop app për printim të faturave dhe raporteve për Restaurant POS. Funksionon **offline** me sinkronizim automatik.

## Features

- ✅ **Offline Support** - Printon edhe kur nuk ka lidhje me backend
- ✅ **Auto Sync** - Sinkronizon automatikisht kur lidhja rikthehet
- ✅ **Queue System** - Ruan print jobs në lokal dhe i printon në radhë
- ✅ **System Tray** - Minimizohet në system tray
- ✅ **Auto Start** - Mund të startojë automatikisht me Windows
- ✅ **Status Display** - Shfaq status në real-time
- ✅ **Settings UI** - Konfigurim i lehtë

## Tech Stack

- **Electron** - Desktop framework
- **React + TypeScript** - UI
- **Tailwind CSS** - Styling (nga frontend ekzistues)
- **escpos** - Printer library
- **electron-store** - Local storage
- **axios** - HTTP client

## Setup

### 1. Install Dependencies

```bash
cd desktop-printer-app
npm install
```

### 2. Development

```bash
npm run dev
```

Kjo do të startojë:
- Electron main process
- Vite dev server për renderer (React)

### 3. Build

```bash
npm run build
```

### 4. Package

```bash
npm run package:win    # Windows
npm run package:mac    # macOS
npm run package:linux  # Linux
```

## Struktura

```
desktop-printer-app/
├── src/
│   ├── main/              # Electron main process
│   │   ├── main.ts        # Main entry point
│   │   └── preload.ts     # Preload script
│   ├── renderer/          # React UI
│   │   ├── App.tsx
│   │   ├── Status.tsx
│   │   ├── Settings.tsx
│   │   └── components/    # UI components (nga frontend)
│   ├── printer/           # Printer service
│   ├── api/               # API client & queue
│   └── config/             # Config service
├── assets/                 # Icons, styles
└── dist/                   # Build output
```

## Offline Architecture

### Queue System

1. **Print jobs** ruhen në lokal (`print-queue.json`)
2. **Printohen** në printer lokal (USB ose Network)
3. **Sinkronizohen** me backend kur lidhja rikthehet
4. **Ruhen** për historik (mund të fshihen pas sync)

### Sync Mechanism

- **Auto sync** çdo 30 sekonda (konfigurueshëm)
- **Manual sync** nga UI
- **Retry** për failed jobs
- **Status tracking** për çdo job

## Configuration

Settings ruhen në `electron-store`:
- `backendUrl` - Backend API URL
- `apiKey` - API key për authentication
- `printerPath` - Printer path (network://IP:PORT ose usb://path)
- `autoStart` - Auto start me Windows
- `minimizeToTray` - Minimizo në tray
- `syncInterval` - Sync interval në sekonda

## Printer Support

- ✅ **Network Printers** - `network://192.168.1.100:9100`
- ✅ **USB Printers** - `usb://path` ose auto-detect

## Next Steps

1. ✅ Krijo strukturën bazë
2. ⏳ Implemento React UI (Status, Settings, Logs)
3. ⏳ Kopjo komponente UI nga frontend
4. ⏳ Testo offline queue
5. ⏳ Testo sync mechanism
6. ⏳ Package për Windows

