import { globSync, statSync } from 'node:fs'
import { defineConfig } from 'vite'

// Только размеры, без импорта GLB и без предварительных запросов HEAD.
const sizes = Object.fromEntries(
  globSync([
    'public/{Poer.glb,fleet/*.glb,route/*}',
    'assets/environment/{road-shadows.bin,ripples.webp,reflection.webp,wake.webp}',
  ]).map((path) => [
    path.replaceAll('\\', '/').replace(/^(public|assets\/environment)\//, ''),
    statSync(path).size,
  ]),
)

export default defineConfig({
  base: './',
  define: { __START_SIZES__: JSON.stringify(sizes) },
  build: { target: 'es2022' },
})
