declare const __MODEL_VERSIONS__: Record<string, string>

// Старт и каталог делят один адрес. В реестре и прогрессе остаются имена файлов.
export function asset(path: string) {
  const version = import.meta.env?.PROD && __MODEL_VERSIONS__[path]
  return (import.meta.env?.BASE_URL ?? './') + path + (version ? '?v=' + version : '')
}
