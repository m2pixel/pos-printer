# Si të ekzekutosh aplikacionin në dev mode

## Komanda kryesore:
```bash
npm run dev
```

Kjo komandë ekzekuton njëkohësisht:
- `npm run dev:renderer` - Starton Vite dev server në port 3001
- `npm run dev:main` - Kompajlon main process dhe starton Electron

## Nëse ndryshimet nuk shfaqen:

### 1. Restart aplikacionin:
- Mbyll aplikacionin Electron plotësisht
- Ekzekuto përsëri `npm run dev`

### 2. Pastro cache dhe restart:
```bash
# Në një terminal të ri:
cd desktop
rm -rf dist
rm -rf node_modules/.vite
npm run dev
```

### 3. Ose ekzekuto manualisht në terminale të ndara:

**Terminal 1** (Vite dev server):
```bash
cd desktop
npm run dev:renderer
```

**Terminal 2** (Electron):
```bash
cd desktop
npm run dev:main
```

### 4. Për build production dhe test:
```bash
cd desktop
npm run build:renderer
npm run build:main
npm start  # ose ekzekuto direkt: electron dist/main/main.js
```

## Shënime:
- Vite dev server duhet të jetë në port 3001
- Electron në dev mode ngarkon nga `http://localhost:3001`
- Nëse port 3001 është i zënë, ndrysho portin në `vite.config.ts`
- DevTools hapen automatikisht në dev mode

