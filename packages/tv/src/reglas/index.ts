/**
 * Ajustes por país. Todo país funciona sin reglas propias (datos de iptv-org); un archivo aquí solo afina el suyo:
 * apodos de canales, orden, señales locales que iptv-org no marca y guías. Aquí NO van listas ni enlaces de canales:
 * AIONexus no trae ninguno; los agrega cada instalación.
 */
import { MX } from './mx.js';

export interface ReglasPais {
  /** Prefijos de región que también valen en addons («LAT | …»), solo para canales conocidos. */
  prefijosAfines?: string[];
  /** Señales de addons que se anuncian como de este país y no lo son. */
  fueraDeAddons?: RegExp;
  /** Diferencias de nombre en las guías de programación. */
  guia?: { quitar?: RegExp; apodos?: Record<string, string> };
  /** Palabras del nombre que no distinguen un canal de otro. */
  ruido?: string[];
  /** Nombre normalizado → el del canal que es. */
  apodos?: Record<string, string>;
  /** Igual, pero después de quitar sufijos de región e idioma. */
  apodosFinales?: Record<string, string>;
  /** Sufijos de región e idioma que no distinguen un canal («Latin America», «Español»). */
  sufijos?: string;
  /** Prefijos sueltos («FR FRANCE24») que se quitan al agrupar. */
  prefijosSueltos?: string;
  nombres?: Record<string, string>;
  /** Género de un canal (nombre agrupado) cuando sus datos no lo dicen. */
  generos?: Record<string, string>;
  cerrados?: string[];
  /** Recibe el nombre en minúsculas y sin acentos. */
  esLocal?(nombre: string): boolean;
  /** true = fuera; false = dentro aunque iptv-org diga que es de otro país; undefined = lo que diga iptv-org. */
  esExtranjero?(nombre: string, id: string): boolean | undefined;
  /** Entradas de este país en una lista de varios. */
  esDelPais?: RegExp;
  /** Los más conocidos, en orden (nombre agrupado). */
  prioridad?: string[];
  /** Canales de TV abierta: siempre en «Generales». */
  abiertos?: string[];
}
export const REGLAS: Record<string, ReglasPais> = { MX };
