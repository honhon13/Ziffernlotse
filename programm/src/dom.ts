/**
 * Baut ein Element — ohne Framework. Texte werden immer als Textknoten
 * eingesetzt: Was aus einer Datei oder von außen kommt, wird nie als HTML gelesen.
 */
export type Kind = Node | string | null | undefined | false
export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  eigenschaften: Record<string, string | number | boolean | ((e: Event) => void) | undefined> = {},
  ...kinder: Kind[]
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag)
  for (const [name, wert] of Object.entries(eigenschaften)) {
    if (wert === undefined || wert === false) continue
    if (typeof wert === 'function') el.addEventListener(name, wert)
    else if (name === 'class') el.className = String(wert)
    else if (wert === true) el.setAttribute(name, '')
    else el.setAttribute(name, String(wert))
  }
  for (const kind of kinder) if (kind) el.append(kind)
  return el
}
