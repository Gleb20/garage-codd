import { readFileSync, writeFileSync } from 'node:fs'
import { conditions } from './validate.mjs'
import { createHash } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import sharp from 'sharp'
import assert from 'node:assert/strict'
import { pairedMetrics, phaseStats, startStats } from './stats.mjs'

const read = (file) => JSON.parse(readFileSync(file + '.json'))
const fmt = (value) => (value == null ? '—' : Number(value.toFixed(3)))
const escape = (s) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
const encode = (data) => JSON.stringify(data).replaceAll('<', '\\u003c')

async function pixels(a, b) {
  const first = readFileSync(a),
    second = readFileSync(b)
  if (first.equals(second)) return { identical: true, mae: 0, max: 0 }
  const x = await sharp(first).raw().toBuffer(),
    y = await sharp(second).raw().toBuffer()
  assert.equal(x.length, y.length)
  let sum = 0,
    max = 0
  for (let i = 0; i < x.length; i++) {
    const d = Math.abs(x[i] - y[i])
    sum += d
    max = Math.max(max, d)
  }
  return { identical: false, mae: sum / x.length, max }
}
function measurements(kind, data) {
  if (kind === 'start') return { cold: startStats(data.cold), warm: startStats(data.warm) }
  const out = {}
  for (const [name, rows] of Object.entries(data.phases)) {
    const stats = (out[name] = phaseStats(rows))
    const begin = rows[0].t - rows[0].submit,
      end = rows.at(-1).t
    const events = data.shader.filter((e) => e.t >= begin && e.t < end && e.stage)
    stats.links = events.filter((e) => e.key === 'linkProgram').length
    stats.programAPI = events.reduce((sum, e) => sum + e.ms, 0)
    const step = data.loads.find((e) => e.name === name)
    if (step) {
      stats.decode = step.decoded - step.start
      stats.toNextUpdate = step.seen - step.decoded
    }
    const burst = rows.find((f) => f.parts.probe)
    if (burst) {
      stats.probeSubmit = burst.submit
      stats.probeCPU = burst.parts.probe.cpu
      stats.filterCPU = burst.parts.filter?.cpu
    }
  }
  return out
}

export async function report(out) {
  const manifest = read(out + '/manifest')
  const same = isDeepStrictEqual(manifest.files.A, manifest.files.B)
  const pictures = [],
    groups = {},
    requests = {}
  const validate = conditions(manifest)
  const reportVersion = createHash('sha256')
    .update(readFileSync(new URL('./stats.mjs', import.meta.url)))
    .update(readFileSync(new URL(import.meta.url)))
    .digest('hex')
  let browser, gpu
  for (const screen of ['desktop', 'portrait'])
    for (const dpr of [1, 2]) {
      const view = screen + '-' + dpr
      const base = 'frames-' + view + '-local-1-'
      const [a, b] = ['A', 'B'].map((side) => {
        const item = read(out + '/' + base + side)
        validate(item, {
          kind: 'frames',
          pair: 1,
          side,
          mobile: screen === 'portrait',
          limited: false,
          dpr,
        })
        return item.data
      })
      assert.deepEqual(a.buffer, b.buffer)
      assert.equal(a.renderDpr, b.renderDpr)
      assert.deepEqual(
        a.poses.map((f) => f.name),
        b.poses.map((f) => f.name),
      )
      for (const [index, f] of a.poses.entries()) {
        const path = (side) => base + side + '/' + f.name + '.jpg'
        const diff = await pixels(out + '/' + path('A'), out + '/' + path('B'))
        const poseMatch = isDeepStrictEqual(f.pose, b.poses[index].pose)
        pictures.push({ view, name: f.name, poseMatch, ...diff, a: path('A'), b: path('B') })
      }
      for (const [kind, net] of [
        ['start', 'local'],
        ['start', 'limited'],
        ['drive', 'local'],
      ]) {
        const stem = [kind, view, net].join('-')
        const series = { A: [], B: [] }
        for (let pair = 1; pair <= 5; pair++)
          for (const side of ['A', 'B']) {
            const { meta, data } = read(out + '/' + stem + '-' + pair + '-' + side)
            validate(
              { meta, data },
              { kind, pair, side, mobile: screen === 'portrait', limited: net === 'limited', dpr },
            )
            browser = meta.browser
            gpu = a.gpu
            if (kind === 'start') {
              for (const [cache, r] of Object.entries(data)) {
                const record = (requests[stem + '-' + cache + '-' + side] ??= {})
                for (const e of r.http) record[e.path] = (record[e.path] || 0) + 1
              }
            }
            series[side].push(measurements(kind, data))
          }
        for (const phase of new Set([...series.A, ...series.B].flatMap((s) => Object.keys(s)))) {
          groups[stem + '-' + phase] = pairedMetrics(series, phase, same)
        }
      }
    }
  writeFileSync(
    out + '/report.json',
    JSON.stringify({ reportVersion, browser, gpu, same, groups, requests, pictures }, null, 2),
  )
  const tables = Object.fromEntries(
    Object.entries(groups).map(([k, group]) => [
      k,
      Object.entries(group)
        .map(([metric, r]) => {
          const col = (v) => (!v ? '—' : fmt(v.median) + ' [' + fmt(v.min) + '…' + fmt(v.max) + ']')
          return (
            '<tr><td>' +
            escape(metric) +
            '</td>' +
            (r
              ? '<td>' +
                col(r.A) +
                '</td><td>' +
                col(r.B) +
                '</td><td>' +
                fmt(r.delta) +
                '</td><td>' +
                fmt(r.changePct) +
                '</td><td>' +
                (r.wins == null ? '—' : r.wins + '/5') +
                '</td>'
              : '<td colspan="5">Нет данных</td>') +
            '</tr>'
          )
        })
        .join(''),
    ]),
  )
  const options = (xs) =>
    xs.map((v, i) => '<option value="' + i + '">' + escape(v) + '</option>').join('')
  const label = same ? 'Повтор A' : 'Вариант'
  writeFileSync(
    out + '/index.html',
    `<!doctype html><html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Гараж ЦОДД · Сравнение</title>
<style>
*{box-sizing:border-box}body{max-width:1380px;margin:auto;padding:2vw 3vw 48px;background:#101418;color:#eff4f7;font:16px/1.45 system-ui}h1{font-size:clamp(24px,4vw,48px);letter-spacing:-.04em;margin:8px 0}p,small{color:#bac5cd}select,button{font:inherit;color:inherit;background:#243139;padding:9px 14px;border:0;border-radius:6px;max-width:100%}input{width:100%;accent-color:#b7ff80}nav{display:flex;gap:6px;align-items:center;margin:14px 0}figure{position:relative;margin:0 auto;width:fit-content}img{display:block;max-height:70vh;max-width:100%}#comp{position:absolute;inset:0;width:100%;clip-path:inset(0 0 0 50%)}i{position:absolute;top:0;bottom:0;left:50%;border-left:1px solid white}a{color:#b7ff80}section{overflow:auto}table{border-collapse:collapse;white-space:nowrap;font-variant-numeric:tabular-nums;width:100%;font-size:14px}td,th{padding:8px;text-align:right;border-bottom:1px solid #354249}tr>:first-child{text-align:left}th{color:#b7ff80}
</style>
<h1>Гараж ЦОДД · A / ${label}</h1>
<small>${escape(gpu || 'GPU недоступен')} · Chrome ${escape(browser)} · ${same ? 'Контроль шума измерений. Состав файлов совпал.' : 'Состав сборок различается.'}</small>
<nav><button id="prev" aria-label="Назад">←</button><select aria-label="Ракурс" id="pose">${options(pictures.map((p) => p.view + ' · ' + p.name))}</select><button id="next" aria-label="Вперёд">→</button></nav>
<figure><img id="orig" alt="База"><img id="comp" alt="${label}"><i></i></figure>
<input id="split" type="range" aria-label="Граница сравнения" value="50">
<a id="left">A</a> · <a id="right">${label}</a> · <small id="status"></small>
<h2>Пять пар</h2>
<select id="group" aria-label="Замер">${options(Object.keys(groups))}</select>
<p>Медиана [минимум…максимум]. Время в мс, память текстур в МиБ. В последнем столбце учтены улучшения за пределами размаха A. <a href="report.json">Подробный отчёт</a></p>
<section><table><thead><tr><th>Метрика</th><th>A</th><th>${label}</th><th>Δ</th><th>Δ %</th><th>Пары</th></tr></thead><tbody></tbody></table></section>
<script>
const frames=${encode(pictures)},tables=${encode(Object.values(tables))},el=id=>document.getElementById(id)
function show(){
const f=frames[el('pose').selectedIndex]
el('orig').src=el('left').href=f.a
el('comp').src=el('right').href=f.b
el('status').textContent=(f.poseMatch?'Поза совпала':'Разные позы!')+' · '+(f.identical?'JPEG совпали':'MAE '+f.mae.toFixed(3)+' из 255, максимум '+f.max)
}
for(const [id,n] of [['prev',-1],['next',1]])el(id).onclick=()=>{el('pose').selectedIndex=(el('pose').selectedIndex+n+frames.length)%frames.length;show()}
el('split').oninput=e=>{document.querySelector('i').style.left=e.target.value+'%';el('comp').style.clipPath='inset(0 0 0 '+e.target.value+'%)'}
el('pose').onchange=show
el('group').onchange=()=>document.querySelector('tbody').innerHTML=tables[el('group').selectedIndex]
show();el('group').onchange()
</script></html>`,
  )
  console.log({
    same,
    groups: Object.keys(groups).length,
    frames: pictures.length,
    poseMismatch: pictures.filter((p) => !p.poseMatch).length,
    different: pictures.filter((p) => !p.identical).length,
  })
}
