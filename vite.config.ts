import { globSync, readFileSync, statSync } from 'node:fs'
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
  plugins: [
    {
      name: 'startup-wheel',
      transformIndexHtml(html) {
        // Обычный встроенный скрипт и в dev, и в dist. Не ждём граф зависимостей модуля.
        const code = ['draw.js', 'wheel.js']
          .map((name) => readFileSync('src/startup/' + name, 'utf8'))
          .join('\n')
        const shader = readFileSync('src/startup/wheel.frag', 'utf8')
        return html.replace('/* startup-wheel */', () =>
          code.replace("'wheel.frag'", () => JSON.stringify(shader)),
        )
      },
    },
  ],
  define: { __START_SIZES__: JSON.stringify(sizes) },
  build: { target: 'es2022' },
})
