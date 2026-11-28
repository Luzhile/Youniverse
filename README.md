# Youniverse

Spatial task & personal universe prototype built with React, TypeScript, Three.js, Zustand, and Dexie.

## Project Structure

```text
.
├── .github/workflows/   # GitHub Actions (auto-deploy to GitHub Pages)
├── docs/                # PRD, copywriting review, and design references
├── public/              # Static assets
├── scripts/             # Single-file HTML build script
├── src/                 # Application source code
│   ├── ai/              # Heuristic / AI providers
│   ├── core/            # Three.js engine, camera, navigation, particles, physics, audio
│   ├── data/            # Dexie DB, presets, repository, backup
│   ├── features/        # Feature rules & unit tests
│   ├── lab/             # Particle / Ship / Station labs
│   ├── store/           # Zustand state store
│   ├── ui/              # HUD & overlay UI components
│   └── uilab/           # UI lab
├── index.html
├── package.json
├── tsconfig.json
└── vite.config.ts
```

## Development

```bash
npm install
npm run dev
```

## Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start local Vite dev server |
| `npm run build` | Typecheck and build production bundle to `dist/` |
| `npm run build:single` | Build standalone offline `Youniverse.html` |
| `npm run preview` | Preview production build locally |
| `npm run typecheck` | Run TypeScript type checking |
| `npm test` | Run Vitest unit tests |

## Deploying to GitHub & GitHub Pages

1. Create a new repository on GitHub.
2. Link and push this folder:
   ```bash
   git remote add origin https://github.com/<your-username>/<your-repo>.git
   git push -u origin main
   ```
3. In your GitHub repository, open **Settings → Pages**, and set **Source** to **GitHub Actions**.
4. Every push to `main` will automatically run `typecheck`, `test`, `build`, and deploy `dist/` to GitHub Pages.
