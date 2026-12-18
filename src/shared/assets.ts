// Both a project site (/garage-codd/) and a local preview resolve from index.html.
export function asset(path: string) {
  return (import.meta.env?.BASE_URL ?? './') + path
}
