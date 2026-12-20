import assert from 'node:assert/strict'
const q = (xs, p) => xs.toSorted((a, b) => a - b)[Math.ceil(xs.length * p) - 1]
const extent = (xs) => ({ median: q(xs, 0.5), min: Math.min(...xs), max: Math.max(...xs) })

export function compare(a, b, higher = false) {
  assert(a.length === 5 && b.length === 5)
  if (![...a, ...b].every(Number.isFinite)) return null
  const A = extent(a),
    B = extent(b)
  const delta = B.median - A.median
  const changePct = A.median ? (100 * delta) / A.median : null
  const direction = higher ? 1 : -1
  const pairs = a.map((v, i) => ({
    a: v,
    b: b[i],
    delta: b[i] - v,
    pct: v ? (100 * (b[i] - v)) / v : null,
  }))
  const wins = pairs.filter((p) => direction * p.delta > A.max - A.min).length
  return {
    A,
    B,
    delta,
    changePct,
    pairs,
    wins,
    candidate: wins >= 4 && changePct !== null && direction * changePct >= 5,
  }
}

export function phaseStats(rows) {
  const stats = {
    frames: rows.length,
    fps: (1000 * rows.length) / rows.reduce((s, f) => s + f.raf, 0),
  }
  function series(key, vals) {
    const valid = vals.filter(Number.isFinite)
    for (const [suffix, p] of [
      ['P50', 0.5],
      ['P95', 0.95],
      ['Max', 1],
    ])
      stats[key + suffix] = valid.length >= 0.95 * vals.length ? q(valid, p) : null
  }
  for (const key of [
    'raf',
    'submit',
    'cpu',
    'updateToSubmit',
    'gpu',
    'passes',
    'calls',
    'tris',
    'programs',
    'textures',
    'mib',
    'legacyMib',
  ])
    series(
      key,
      rows.map((f) => f[key]),
    )
  stats.gpuSamples = rows.filter((f) => Number.isFinite(f.gpu)).length
  for (const key of ['mirror', 'probe', 'filter', 'screen', 'extra']) {
    for (const field of ['passes', 'cpu', 'calls', 'tris']) {
      const xs = rows.map((f) => (f.parts[key] ? f.parts[key][field] : 0))
      stats[key + '-' + field] =
        xs.every(Number.isFinite) && rows.some((f) => f.parts[key])
          ? xs.reduce((a, b) => a + b, 0) / xs.length
          : null
    }
  }
  return stats
}

export function resourceKey(path) {
  return path.replace(/^(\/assets\/.+)-[A-Za-z0-9_-]{8}(\.[^.]+)$/, '$1$2')
}

export function pairedMetrics(series, phase, control = false) {
  const all = [...series.A, ...series.B]
  const metrics = new Set(all.flatMap((s) => Object.keys(s[phase] ?? {})))
  const result = {}
  for (const metric of metrics) {
    const values = (side) => series[side].map((s) => s[phase]?.[metric])
    const a = values('A'),
      b = values('B')
    const r = compare(a, b, metric === 'fps')
    const sample = ['frames', 'gpuSamples', 'requestsWarmMissed'].includes(metric)
    if (r && sample) {
      r.wins = null
      r.candidate = false
    }
    if (r && control) {
      r.noiseThreshold = r.candidate
      r.candidate = false
    }
    result[metric] = r ?? {
      candidate: false,
      wins: null,
      A: a.every(Number.isFinite) ? extent(a) : null,
      B: b.every(Number.isFinite) ? extent(b) : null,
      missing: true,
    }
  }
  return result
}
export function startStats(r) {
  const m = r.marks
  const stats = {
    http: r.http.length,
    requestsWarmMissed: r.cacheMisses.length,
    requests: r.resources.length,
    bodyBytes: r.bodyBytes,
    responseBytes: r.responseBytes,
    entry: m.entry,
    fcp: r.fcp,
    wheel: r.wheel.first,
    wheelContext: r.wheel.context,
    wheelPrepare: r.wheel.prepare,
    stageContext: r.contexts.find((c) => c.stage)?.ms,
    takeOverContext: r.contexts.find((c) => !c.stage)?.ms,
    resources: m.resources,
    loadAndDecode: m.scene - m.resources,
    road: m.road - m.scene,
    mount: m.mounted - m.road,
    prepare: m.prepared - m.mounted,
    firstRender: m.frame - m.prepared,
    frame: m.frame,
    interactive: m.interactive,
    intro: m.interactive - m.frame,
    links: r.shader.linkProgram.n,
    shaderAPI: Object.values(r.shader).reduce((s, v) => s + v.ms, 0),
  }
  for (const e of r.resources)
    if (e.decodeMs != null) stats['decode:' + resourceKey(e.path)] = e.decodeMs
  return stats
}
