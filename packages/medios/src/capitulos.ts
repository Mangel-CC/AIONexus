/** Capítulos útiles → saltos (intro, resumen, créditos, post-créditos). Port de chapter_fields de aioproxy. */
import type { InfoMedio } from './sondeo.js';

const GENERICO = /^(?:chapter|cap[ií]tulo|chap|part|parte|prologue|pr[oó]logo|ch)\s*[\w.]{0,4}$|^\d+$|^\d{1,2}:\d{2}/i;
const TIPOS: [string, RegExp][] = [
  ['post-credits', /post.?credits?|after.?credits?|stinger|post.?cr[eé]ditos|escena post/i],
  ['recap', /\brecap\b|previously|resumen|anteriormente/i],
  ['intro', /\bopening\b|^op\d*\b|\bop\s*\d*$|\bintro\b|\bopening theme\b/i],
  ['outro', /\bending\b|^ed\d*\b|\bed\s*\d*$|credits|cr[eé]ditos|preview|avance|next episode|pr[oó]ximo episodio/i],
];
const r3 = (n: number) => Math.round(n * 1000) / 1000;

export interface CamposCapitulos {
  chapters?: { title: string; start: number; end: number }[];
  skipSegments?: { type: string; start_sec: number; end_sec: number }[];
}

/** Campos para el stream (formato que ya entiende Nuvio vía aioproxy); {} si no hay nada útil. */
export function camposCapitulos(info: InfoMedio | null | undefined): CamposCapitulos {
  const utiles = (info?.capitulos ?? []).filter((c) => c.titulo && !GENERICO.test(c.titulo) && c.fin - c.inicio >= 5);
  if (!utiles.length) return {};
  const segs: { type: string; start_sec: number; end_sec: number }[] = [];
  for (const c of utiles) {
    const tipo = TIPOS.find(([, re]) => re.test(c.titulo))?.[0];
    if (!tipo) continue;
    const ult = segs[segs.length - 1];
    // Ending + Preview seguidos son un solo bloque.
    if (ult && ult.type === tipo && Math.abs(ult.end_sec - c.inicio) <= 1) ult.end_sec = r3(c.fin);
    else segs.push({ type: tipo, start_sec: r3(c.inicio), end_sec: r3(c.fin) });
  }
  const out: CamposCapitulos = { chapters: utiles.map((c) => ({ title: c.titulo, start: r3(c.inicio), end: r3(c.fin) })) };
  if (segs.length) out.skipSegments = segs;
  return out;
}
