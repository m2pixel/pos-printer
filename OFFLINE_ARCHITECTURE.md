# Offline Architecture - Desktop Printer App

## Përmbledhje

Desktop app funksionon **offline-first** me sinkronizim automatik. Print jobs ruhen në lokal dhe printohen edhe kur nuk ka lidhje me backend.

---

## Arkitektura

### 1. Queue System (Offline Storage)

**Lokacioni:** `print-queue.json` në `userData` folder

**Struktura:**
```json
{
  "job_1234567890_abc": {
    "id": "job_1234567890_abc",
    "type": "invoice",
    "data": { ... },
    "status": "pending" | "processing" | "completed" | "failed",
    "createdAt": 1234567890,
    "completedAt": 1234567891,
    "synced": false,
    "error": "..."
  }
}
```

**Flow:**
1. Print job merret nga backend (nëse online) ose shtohet manualisht
2. Ruhet në `print-queue.json`
3. Printohet në printer lokal
4. Status update në queue
5. Sinkronizohet me backend kur lidhja rikthehet

---

### 2. Sync Mechanism

**Auto Sync:**
- Çdo 30 sekonda (konfigurueshëm)
- Kontrollon lidhjen me backend
- Nëse online, sinkronizon pending jobs
- Mark completed jobs si synced

**Manual Sync:**
- Butoni "Sync" në UI
- Trigger manual sync
- Shfaq status në real-time

**Retry Logic:**
- Failed jobs mbeten në queue
- Retry automatik në sync tjetër
- Max retries: 3 (konfigurueshëm)

---

### 3. Printer Service

**Offline Support:**
- Printer funksionon edhe offline
- Print jobs ruhen në lokal
- Printohen në radhë (FIFO)
- Status tracking për çdo job

**Connection Types:**
- **Network:** `network://192.168.1.100:9100`
- **USB:** `usb://path` ose auto-detect

---

### 4. API Service

**Connection Status:**
- Auto-check çdo 5 sekonda
- Cache status për 30 sekonda
- Manual test connection

**Offline Mode:**
- Nëse backend nuk është i arritshëm:
  - Print jobs ruhen në lokal
  - Printohen në printer lokal
  - Sinkronizohen kur lidhja rikthehet

---

## Flow Diagram

```
Backend (Cloud)
    ↓ (HTTP/WebSocket)
Desktop App
    ↓
Queue Service (Offline Storage)
    ↓
Printer Service (Local Printer)
    ↓
Print Queue (print-queue.json)
    ↓
Sync Service (Auto/Manual)
    ↓
Backend (Mark as completed)
```

---

## Features

### ✅ Offline Support
- Print jobs ruhen në lokal
- Printohen edhe offline
- Sinkronizohen kur online

### ✅ Auto Sync
- Sync automatik çdo 30 sekonda
- Manual sync nga UI
- Status tracking

### ✅ Queue Management
- FIFO (First In, First Out)
- Status tracking (pending, processing, completed, failed)
- Error handling dhe retry

### ✅ Connection Status
- Real-time status display
- Auto-reconnect
- Manual test connection

---

## Configuration

**Settings në `electron-store`:**
- `backendUrl` - Backend API URL
- `apiKey` - API key për authentication
- `printerPath` - Printer path
- `syncInterval` - Sync interval (sekonda)
- `autoStart` - Auto start me Windows
- `minimizeToTray` - Minimizo në tray

---

## Error Handling

### Network Errors
- Print jobs ruhen në lokal
- Retry automatik kur lidhja rikthehet
- Error logging për troubleshooting

### Printer Errors
- Error tracking për çdo job
- Retry logic
- Status update në queue

### Sync Errors
- Failed syncs loggohen
- Retry në sync tjetër
- Manual sync option

---

## Next Steps

1. ✅ Queue system implementuar
2. ✅ Sync mechanism implementuar
3. ✅ Offline storage implementuar
4. ⏳ Test offline functionality
5. ⏳ Test sync mechanism
6. ⏳ Error handling improvements
7. ⏳ Retry logic improvements

