/**
 * Extensiones opcionales del servidor: cada carpeta de `apps/core/extensiones/` con un `index.ts` que exporta
 * por defecto una `Extension`. Sin carpetas, el servidor funciona igual.
 */
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import type { ClienteNuvio } from '@aionexus/int-nuvio';
import type { Medios } from '@aionexus/medios';
import type { Credenciales, Especificacion, PerfilEfectivo, Verificador } from '@aionexus/modelo';
import type { Perfiles } from '@aionexus/perfiles';
import type { Registro } from '@aionexus/registro';
import type { Analisis, ReglaAddon } from '@aionexus/reproduccion';
import type { Salud } from '@aionexus/salud';
import type { Html } from '@aionexus/ui';
import type { TareaNocturna } from './precalentamiento.js';

export interface ContextoExtension {
  app: FastifyInstance; perfiles: Perfiles; registro: Registro; salud: Salud; medios: Medios; reglas: ReglaAddon[];
  datos: string; clave: string; baseUrl: string; puerto: number | string;
  /** Dirección de un perfil a partir de su enlace. */
  baseDe: (token: string) => string;
  /** Cabecera `x-aionexus-compartir` de las peticiones internas que necesitan varias versiones, no solo la elegida. */
  claveInterna: string;
  /** Cuenta de Nuvio vinculada a un perfil. */
  nuvioDe: (perfilId: string) => { cliente: ClienteNuvio; indice: number } | null;
  /** Perfil principal con enlace. */
  principal: () => ReturnType<Perfiles['listar']>[number] | undefined;
  /** Búsquedas completas guardadas de un título («movie/tt…» o «series/tt…:S:E»), una por perfil. */
  guardadas: (titulo: string) => any[][];
}
export interface VersionesAnalizadas {
  id: string; clave: string; perfil: PerfilEfectivo; analisis: Map<any, Analisis>;
  /** Enlaces web que no entraron en la lista y guardados cuyo enlace ya venció. */
  paginas: any[]; vencidas: any[];
  /** La respuesta rápida no consultó todos los addons. */
  parcial: boolean; t: number;
}
export interface PedidoCombinado {
  perfil: PerfilEfectivo; cred: Credenciales; tipo: string; id: string; elegida: any; verId?: string;
  /** `entrega`: alguien espera la respuesta. Los otros dos solo dejan algo preparado. */
  cuando: 'entrega' | 'siguiente' | 'adelanto';
}
export interface UtilesAjustes {
  fecha: (ms: number) => string; hora: (ms: number) => string;
  fila: (nombre: string, valor: Html | string, accion?: Html) => Html;
}
export interface Extension {
  /** Enlaces que se entregan tal cual, sin sondearlos ni combinarlos. */
  noEnvolver?: RegExp;
  reglas?: ReglaAddon[];
  /** Traducciones al inglés de sus textos. */
  textos?: Record<string, string>;
  registrar?(c: ContextoExtension): void;
  /** Pistas reales de los archivos, por hash. */
  verificador?: Verificador;
  /** Audio, subtítulos y calidad disponibles de un título, para los pósters. */
  disponibilidad?: (tipo: 'movie' | 'tv', id: string, episodio?: { s: number; e: number }) => Promise<unknown>;
  /** Reconoce sus enlaces internos y dice qué archivo de TorBox es cada uno. */
  resolver?(url: string): { hash: string; archivo: string; temporada?: number; episodio?: number } | null;
  /** Direcciones que ya salen de un proxy propio: no se vuelven a pasar por el servidor. */
  esProxyPropio?(url: string): boolean;
  /** Alguien pidió las versiones de un video desde este cliente. */
  alPedir?(id: string, agente: string): void;
  /** Con versiones propias se contesta al momento y los demás addons se consultan por detrás. */
  tieneVersiones?(id: string): Promise<boolean>;
  /** Versiones que trajo una búsqueda. Devuelve cuántas guardó. */
  recibidas?(id: string, versiones: any[]): Promise<number>;
  /** Pistas reales de versiones sin hash. */
  pistas?(versiones: any[]): Promise<Map<any, Especificacion>>;
  analizadas?(o: VersionesAnalizadas): void;
  /** Una versión mejor en lugar de la elegida, o null. */
  combinar?(o: PedidoCombinado): Promise<{ url: string; description?: string; behaviorHints?: object } | null>;
  /** Trabajo y ajustes que se suman al precalentamiento. */
  readonly noche?: TareaNocturna;
  /** Qué hace cada una de sus fuentes, para Panel → Fuentes. */
  descripciones?(): [RegExp, string][];
  /** Último paso antes de entregar las versiones ya ordenadas. */
  entregar?(versiones: any[], o: { token: string; perfilId: string; titulo: string }): any[];
  /** Apartado en Ajustes, solo para administradores. Sus formularios van a `/panel/ajustes/extension/…`. */
  ajustes?(u: UtilesAjustes): Html | '';
}

export const CARPETA = path.join(import.meta.dirname, '..', 'extensiones');
export async function cargarExtensiones(carpeta = CARPETA): Promise<Extension[]> {
  if (!fs.existsSync(carpeta)) return [];
  const rutas = fs.readdirSync(carpeta).sort().map((x) => path.join(carpeta, x, 'index.ts')).filter((x) => fs.existsSync(x));
  return Promise.all(rutas.map(async (x) => (await import(pathToFileURL(x).href)).default as Extension));
}
/** Une los patrones en uno solo, sin distinguir mayúsculas. */
export const unirPatrones = (base: RegExp, xs: Extension[]) =>
  new RegExp([base, ...xs.flatMap((x) => x.noEnvolver ?? [])].map((r) => `(?:${r.source})`).join('|'), 'i');
