/**
 * Contrato de verificación de archivos (pistas reales leídas del archivo).
 * Lo implementan extensiones opcionales; sin ninguna,
 * Reproducción decide solo por lo que declaran los nombres.
 */
export interface PistaAudio { lang: string; title?: string; channels?: number; codec?: string }
export interface PistaSub { lang: string; title?: string; forced?: boolean }
export interface Especificacion {
  audio: PistaAudio[];
  subs: PistaSub[];
  video?: { height?: number; hdr?: string | null; codec?: string };
  /** Ejecutables o scripts junto al video (.exe, .vbs, .bat…): sospechoso. */
  exec?: string[];
  chapters?: { n: number; intro?: boolean; outro?: boolean };
}
export interface Verificador {
  nombre: string;
  /** Especificaciones ya verificadas por hash (minúsculas). Nunca debe tardar más de ~1.5 s. */
  especificaciones(hashes: string[], nombres?: Record<string, string>): Promise<Record<string, Especificacion>>;
}
