import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { build } from 'vite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const outDir = path.join(rootDir, 'dist-single');
const targetHtmlPath = path.join(rootDir, 'Youniverse.html');

async function main() {
  await build({
    root: rootDir,
    configFile: false,
    base: './',
    plugins: [react()],
    build: {
      outDir,
      emptyOutDir: true,
      cssCodeSplit: false,
      assetsInlineLimit: 100_000_000,
      sourcemap: false,
      rollupOptions: {
        output: {
          format: 'iife',
          inlineDynamicImports: true,
          entryFileNames: 'bundle.js',
          assetFileNames: 'bundle.[ext]',
        },
      },
    },
  });

  const indexHtml = fs.readFileSync(path.join(outDir, 'index.html'), 'utf-8');
  let jsCode = fs.readFileSync(path.join(outDir, 'bundle.js'), 'utf-8');
  const cssPath = path.join(outDir, 'bundle.css');
  const cssCode = fs.existsSync(cssPath) ? fs.readFileSync(cssPath, 'utf-8') : '';

  // Inline youniverse-c2b.svg as base64 data URI so file:// works 100% offline
  const logoSvgPath = path.join(rootDir, 'public', 'youniverse-c2b.svg');
  if (fs.existsSync(logoSvgPath)) {
    const svgBase64 = fs.readFileSync(logoSvgPath).toString('base64');
    const dataUri = `data:image/svg+xml;base64,${svgBase64}`;
    jsCode = jsCode.split('./youniverse-c2b.svg').join(dataUri);
    jsCode = jsCode.split('/youniverse-c2b.svg').join(dataUri);
  }

  // Safely escape any literal </script> inside bundled JS
  const safeJs = jsCode.replace(/<\/script>/gi, '<\\/script>');

  // Strip ONLY local Vite-injected stylesheet & script references (keep external font links intact)
  let singleHtml = indexHtml
    .replace(/<link[^>]*href="\.\/bundle\.css"[^>]*>/gi, '')
    .replace(/<script[^>]*src="\.\/bundle\.js"[^>]*><\/script>/gi, '')
    .replace(/<title>.*?<\/title>/i, '<title>Youniverse</title>');

  // Inject inlined CSS into <head> and inlined IIFE JS right before </body>
  // IMPORTANT: Use function replacers so `$&` / `$'` inside minified JS/CSS are NEVER interpreted!
  singleHtml = singleHtml.replace('</head>', () => `  <style>\n${cssCode}\n  </style>\n  </head>`);
  singleHtml = singleHtml.replace('</body>', () => `  <script>\n${safeJs}\n  </script>\n  </body>`);

  fs.writeFileSync(targetHtmlPath, singleHtml, 'utf-8');
  fs.rmSync(outDir, { recursive: true, force: true });

  const sizeMB = (fs.statSync(targetHtmlPath).size / (1024 * 1024)).toFixed(2);
  console.log(`\n✓ Shareable single-file HTML generated: ${targetHtmlPath} (${sizeMB} MB)\n`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
