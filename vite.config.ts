import { hash } from 'node:crypto'
import { globSync, readFileSync, statSync } from 'node:fs'
import { defineConfig } from 'vite'
import { driveFiles } from './tools/drive-poer.mjs'
import { drivePoer } from './src/vehicles/poer/maps.ts'

const glossary = '.agents/skills/visual-brief/references/glossary.html'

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

export default defineConfig(async ({ command }) => {
  const drive = command === 'build' ? await driveFiles() : {}
  const versions: Record<string, string> = {}
  if (command === 'build') {
    sizes[drivePoer] = drive[drivePoer].length
    // Хешируем отгружаемые байты, включая дорожную версию Poer.
    const models = Object.keys(sizes).filter((name) => name.endsWith('.glb'))
    const previews = globSync('*.webp', { cwd: 'public/thumbnails' }).map(
      (file) => 'thumbnails/' + file,
    )
    for (const name of [...models, ...previews].sort()) {
      const bytes = drive[name] ?? readFileSync('public/' + name)
      versions[name] = hash('sha256', bytes).slice(0, 16)
    }
  }
  return {
    base: './',
    plugins: [
      {
        name: 'visual-glossary',
        configureServer(server) {
          server.middlewares.use('/glossary.html', (_req, res) => {
            res.setHeader('Content-Type', 'text/html; charset=utf-8')
            res.end(readFileSync(glossary))
          })
        },
        generateBundle() {
          this.emitFile({
            type: 'asset',
            fileName: 'glossary.html',
            source: readFileSync(glossary),
          })
        },
      },
      {
        name: 'drive-poer',
        apply: 'build',
        generateBundle() {
          for (const [fileName, source] of Object.entries(drive))
            this.emitFile({ type: 'asset', fileName, source })
        },
      },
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
    define: {
      __START_SIZES__: JSON.stringify(sizes),
      __MODEL_VERSIONS__: JSON.stringify(versions),
    },
    build: { target: 'es2022' },
  }
})
