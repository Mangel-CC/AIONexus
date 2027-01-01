/** Quita separadores « • » sueltos al inicio/fin de cada línea (cuando falta un dato de la plantilla). */
export function limpiarTexto(t?: string): string | undefined {
  if (t == null) return t;
  return t.split('\n').map((l) => l.replace(/^(\s*•\s*)+/, '').replace(/(\s*•\s*)+$/, '').replace(/(\s*•\s*){2,}/g, ' • ')).join('\n')
    .replace(/\n{3,}/g, '\n\n').trim();
}

