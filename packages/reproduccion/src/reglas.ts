/**
 * Reglas por addon: datos, no código fijo (portadas de aioproxy: _latino_brid_declares_latino,
 * is_latinobox, is_animeav_stream). Se pueden ampliar con data/reglas-addon.json.
 */
import fs from 'node:fs';

export interface ReglaAddon {
  /** Nombre del addon tal como lo reporta (sin distinguir mayúsculas). */
  addon: string;
  /** El addon pone los idiomas reales en el campo del indexador (Latino Brid: «Inglés/Latino/Japonés»). */
  idiomasEnIndexador?: boolean;
  /** Anuncia latino en releases que no lo traen: solo cuenta si el nombre del archivo lo dice (LatinoBox). */
  latinoSoloSiArchivo?: boolean;
  /** Ofrece versiones dobladas y subtituladas: solo es latino si el nombre coincide con este patrón (AnimeAV: «LAT»; Addon Latam: «LATINO», también manda «SUB»). */
  latinoSiDice?: string;
  /** Siempre es latino por construcción. */
  siempreLatino?: boolean;
  /** Las versiones cuya URL coincide van al final (p. ej. «Agarrar»: piden la descarga, no reproducen). */
  alFinalSiUrl?: string;
  /** Último recurso: se oculta si otro addon ya trae algo en el idioma principal. */
  ultimoRecurso?: boolean;
  /** Archivos guardados en casa: con uno de ellos no se ofrecen los que piden una descarga. */
  local?: boolean;
  /** Sus enlaces no sirven como reserva de otra versión. */
  sinReserva?: boolean;
  /** No usar este addon. */
  excluir?: boolean;
}

export const REGLAS_ADDON: ReglaAddon[] = [
  { addon: 'Latino Brid', idiomasEnIndexador: true },
  { addon: 'LatinoBox', latinoSoloSiArchivo: true },
  { addon: 'AnimeAV', latinoSiDice: '\\bLAT\\b' },
  { addon: 'Addon Latam', latinoSiDice: '\\bLATINO\\b' },
  { addon: 'CloudStream', ultimoRecurso: true },
];

/** Reglas predeterminadas y de extensiones + las del archivo (si existe). Una regla del archivo reemplaza a la del mismo addon. */
export function cargarReglas(ruta?: string, propias: ReglaAddon[] = []): ReglaAddon[] {
  let extra: ReglaAddon[] = [];
  if (ruta && fs.existsSync(ruta)) {
    const d = JSON.parse(fs.readFileSync(ruta, 'utf8'));
    if (!Array.isArray(d) || d.some((r) => typeof r?.addon !== 'string')) throw new Error(`${ruta}: se esperaba una lista de reglas con «addon»`);
    extra = d;
  }
  const nombres = new Set(extra.map((r) => r.addon.toLowerCase()));
  return [...[...REGLAS_ADDON, ...propias].filter((r) => !nombres.has(r.addon.toLowerCase())), ...extra];
}

export function reglaDe(s: any, reglas: ReglaAddon[]): ReglaAddon | undefined {
  const n = String(s?.addon?.name ?? '').toLowerCase();
  return n ? reglas.find((r) => n.includes(r.addon.toLowerCase())) : undefined;
}
