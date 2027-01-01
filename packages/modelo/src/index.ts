export * from './verificacion.js';
export * from './catalogos.js';
export * from './idiomas.js';
import { z } from 'zod';

/** Preferencias de un perfil. Se heredan del perfil padre campo por campo. */
/** Plantilla de formato: nombre (columna izquierda) y descripción de cada versión. */
export const Plantilla = z.object({ name: z.string().max(4000), description: z.string().max(8000) });
export type Plantilla = z.infer<typeof Plantilla>;

/** Lo que valía al faltar una preferencia hasta la 0.1.67: se fija en los perfiles que ya existían para que nada les cambie. */
export const VALORES_ANTERIORES = {
  idiomas: ['Latino', 'Spanish', 'Original'], addons: ['torrentio'], addonsSubtitulos: ['opensubtitles'],
  subtitulos: { idiomas: ['Latino', 'Spanish', 'English'], maximo: 2 }, idiomaMetadatos: 'es-MX',
};

/** Una instalación nueva no trae fuentes ni idiomas elegidos: los pone el alta del perfil y el panel. */
export const Preferencias = z.object({
  /** Idiomas de audio en orden de preferencia (nombres de AIOStreams: 'Latino', 'Spanish', 'Japanese'…). */
  idiomas: z.array(z.string()).default(['Original']),
  /** 'auto': la mejor fuente primero y sola; 'manual': lista ordenada completa. */
  modo: z.enum(['auto', 'manual']).default('manual'),
  /** Resoluciones aceptadas en orden. */
  resoluciones: z.array(z.string()).default(['2160p', '1080p', '720p']),
  /** Addons de streams activos (tipo de preset de AIOStreams core). */
  addons: z.array(z.string()).default([]),
  /** Addons de subtítulos (presets de AIOStreams). */
  addonsSubtitulos: z.array(z.string()).default([]),
  /** Subtítulos de addons que se muestran: idiomas en orden y cuántos de cada uno. */
  subtitulos: z.object({ idiomas: z.array(z.string()).default(['English']), maximo: z.number().int().min(1).max(10).default(2) })
    .default({ idiomas: ['English'], maximo: 2 }),
  /** Idioma de fichas y catálogos (código TMDB). */
  idiomaMetadatos: z.string().default('en-US'),
  /** Catálogos visibles en el cliente. */
  catalogos: z.array(z.object({ type: z.enum(['movie', 'series', 'anime', 'all', 'tv']), id: z.string(), name: z.string(), inicio: z.boolean().optional() }))
    .default([]),
  /** Ajustes de fichas por clave (ver metadatos/fichas.ts); se heredan clave por clave. */
  fichas: z.record(z.string(), z.union([z.string(), z.boolean()])).optional(),
  /** Solo en perfiles derivados: cambios sobre los catálogos del perfil base (ver catalogos.ts). */
  catalogosCambios: z.object({ apagados: z.array(z.string()).optional(), agregados: z.array(z.object({ type: z.enum(['movie', 'series', 'anime', 'all', 'tv']), id: z.string(), name: z.string(), inicio: z.boolean().optional() })).optional(),
    nombres: z.record(z.string(), z.string()).optional(), inicio: z.record(z.string(), z.boolean()).optional(), orden: z.array(z.string()).optional() }).optional(),
  /** Parámetros de diseño de pósters (query de arte con {tmdb_id} {imdb_id} {type}); vacío = póster original. */
  arte: z.string().default(''),
  /**
   * true (como aioproxy): solo audio en el idioma principal; en anime también japonés;
   * en títulos de España también castellano. Si no queda nada, se muestra todo ordenado.
   */
  idiomaEstricto: z.boolean().default(true),
  /** Máximo de resultados en modo manual. */
  maxResultados: z.number().int().positive().default(30),
  /** Formato general de las versiones (plantilla del formateador de core); sin definir = formato predeterminado. */
  formato: Plantilla.optional(),
  /** Formato por addon (por su nombre visible): «propio» = el texto que manda el addon; o una plantilla. */
  formatosAddon: z.record(z.string(), z.union([z.literal('propio'), Plantilla])).default({}),
  /**
   * Configuración de metadatos importada (formato AIOMetadata, sin llaves ni sesión): definiciones de los
   * catálogos, proveedores de fichas, búsqueda, arte. Sin definir = la configuración mínima predeterminada.
   */
  metadatos: z.record(z.string(), z.any()).optional(),
});
export type Preferencias = z.infer<typeof Preferencias>;

export interface Perfil {
  id: string;
  nombre: string;
  padreId: string | null;
  /** Preferencias propias (parciales); las efectivas resultan de la herencia. */
  preferencias: Partial<Preferencias>;
}

export interface PerfilEfectivo extends Perfil {
  efectivas: Preferencias;
}

/** Credenciales por proveedor ya descifradas (solo en memoria). */
export type Credenciales = Partial<Record<'torbox' | 'tmdb' | 'mdblist' | 'tvdb' | 'fanart' | 'gemini' | 'openrouter' | 'publicmetadb' | 'trakt-token' | 'trakt-usuario' | 'mdblist-usuario' | 'simkl-token' | 'simkl-usuario' | 'anilist-token' | 'anilist-usuario' | 'mal-token' | 'mal-usuario', string>>;

export type Evento =
  | { tipo: 'perfil.cambio'; perfilId: string }
  | { tipo: 'pista.verificada'; tituloId: string; idioma: string }
  | { tipo: 'credencial.invalida'; proveedor: string; perfilId?: string };
