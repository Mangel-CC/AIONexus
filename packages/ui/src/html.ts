/** HTML seguro por defecto: todo valor interpolado se escapa salvo que ya sea Html. */
export class Html {
  constructor(readonly s: string) {}
  toString() { return this.s; }
}
const ESC: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const escapar = (v: unknown) => String(v).replace(/[&<>"']/g, (c) => ESC[c]);

/** Valor ya confiable (CSS o JS propios). Nunca pasar datos del usuario. */
export const crudo = (s: string) => new Html(s);

type Valor = Html | string | number | boolean | null | undefined | Valor[];
const pegar = (v: Valor): string =>
  v == null || v === false ? '' : Array.isArray(v) ? v.map(pegar).join('') : v instanceof Html ? v.s : escapar(v);

export function html(partes: TemplateStringsArray, ...vals: Valor[]): Html {
  let out = partes[0];
  vals.forEach((v, i) => { out += pegar(v) + partes[i + 1]; });
  return new Html(out);
}
