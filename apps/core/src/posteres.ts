/**
 * Opciones de pósters de un perfil (la plantilla `arte`: parámetros del motor de arte).
 * Formulario en español por secciones + todos los parámetros en «Avanzado».
 */
export interface OpcionArte { p: string; etiqueta: string; ayuda?: string; tipo: 'lista' | 'casilla' | 'texto' | 'numero' | 'orden' | 'pesos'; opciones?: [string, string][]; defecto?: string; clasico?: boolean }
export interface SeccionArte { titulo: string; ayuda: string; opciones: OpcionArte[]; clasico?: boolean }

/** Fuentes de la calificación y su valor en `*_weights`. */
export const FUENTES_NOTA: [string, string][] = [['imdb', 'IMDb'], ['trakt', 'Trakt'], ['letterboxd', 'Letterboxd'], ['tmdb', 'TMDB'], ['tomatoes', 'Rotten Tomatoes'], ['popcorn', 'RT público'],
  ['metacritic', 'Metacritic'], ['metacriticuser', 'Metacritic público'], ['rogerebert', 'Roger Ebert'], ['myanimelist', 'MyAnimeList']];
export const pesosDe = (v: string | null): Map<string, number> => new Map((v || '').split(',').map((x) => x.split(':')).filter((x) => x.length === 2 && Number.isFinite(Number(x[1]))).map(([k, n]) => [k.trim(), Number(n)]));

/** Lo que puede decir la pastilla (orden predeterminado). */
export const PASTILLA: [string, string][] = [['wins', 'Ganó el Óscar'], ['gg_wins', 'Ganó el Globo de Oro'], ['festival', 'Premio de festival'], ['pic_noms', 'Nominada al Óscar'],
  ['gg_noms', 'Nominada al Globo de Oro'], ['trending', 'En tendencia'], ['cult', 'De culto'], ['new_release', 'Estreno'], ['metacritic', 'Aclamada por la crítica'],
  ['true_story', 'Historia real'], ['structural', 'Miniserie / antología'], ['release_status', 'En cines / próximamente'], ['cast', 'Actor principal'], ['director', 'Director'],
  ['studio', 'Estudio'], ['foreign', 'Idioma extranjero']];
/** Valor de sash_priority → lista ordenada [clave, activo]. */
export function ordenPastilla(v: string | null): [string, boolean][] {
  const vistos = (v || '').split(',').map((x) => x.trim()).filter(Boolean).map((x) => [x.replace(/^-/, ''), !x.startsWith('-')] as [string, boolean]);
  for (const [k] of PASTILLA) if (!vistos.some(([x]) => x === k)) vistos.push([k, false]);
  return vistos;
}
const SI_NO = (p: string, etiqueta: string, defecto: string, ayuda?: string): OpcionArte => ({ p, etiqueta, ayuda, tipo: 'casilla', defecto });

export const SECCIONES_ARTE: SeccionArte[] = [
  { titulo: 'Diseño', ayuda: 'El diseño clásico permite viñetas, barra y franja.', opciones: [
    { p: 'layout', etiqueta: 'Diseño', tipo: 'lista', opciones: [['pill', 'Píldora'], ['default', 'Clásico']], defecto: 'default' },
    { p: 'lat', etiqueta: 'Sello de idioma', ayuda: 'Muestra audio o subtítulos disponibles en el idioma principal del perfil. El escudo indica verificación.', tipo: 'lista', opciones: [['', 'Automático'], ['0', 'Nunca']], defecto: '' },
    { p: 'sash_mode', etiqueta: 'Pastilla o franja', tipo: 'lista', opciones: [['notch', 'Pastilla'], ['sash', 'Franja diagonal'], ['hidden', 'Ocultar']], defecto: 'sash' },
    { p: 'sash_priority', etiqueta: 'Qué puede mostrar la pastilla', ayuda: 'Muestra el primero que aplique, en este orden.', tipo: 'orden' },
  ] },
  { titulo: 'Logo y arte', ayuda: 'El logo del título encima del póster.', opciones: [
    { p: 'logo_language', etiqueta: 'Idioma del logo', tipo: 'lista', opciones: [['es', 'Español'], ['en', 'Inglés'], ['ja', 'Japonés'], ['pt', 'Portugués'], ['fr', 'Francés'], ['it', 'Italiano'], ['de', 'Alemán'], ['ko', 'Coreano']], defecto: 'en' },
    { p: 'logo_priority', etiqueta: 'Si no hay logo en ese idioma', tipo: 'lista', opciones: [['native_original', 'Idioma elegido › original › texto'], ['original_native', 'Original › idioma elegido › texto'], ['native_if_original_english', 'Idioma elegido si es el original, si no inglés'], ['native_text', 'Idioma elegido › texto']], defecto: 'native_original' },
    SI_NO('textless', 'Póster sin texto', 'false', 'Usa la imagen limpia y le pone el logo encima.'),
    SI_NO('use_original_art', 'Póster original sin logo', 'false'),
    { p: 'original_art_source', etiqueta: 'Fuente del póster', tipo: 'lista', opciones: [['primary', 'El principal de TMDB'], ['top_rated', 'El más votado']], defecto: 'primary' },
    { p: 'fallback_bg_style', etiqueta: 'Si no hay póster', tipo: 'lista', opciones: [['photoreal', 'Fondo de foto'], ['minimal', 'Fondo con textura']], defecto: 'photoreal' },
    SI_NO('fallback_to_imdb', 'Buscar en IMDb si TMDB no tiene', 'true'),
  ] },
  { titulo: 'En cines', ayuda: 'Para películas que aún no salen en digital.', opciones: [
    SI_NO('cinema_greyscale', 'Póster en gris mientras solo esté en cines', 'false'),
    SI_NO('cinema_greyscale_skip_if_available', 'No ponerlo en gris si ya hay versión', 'false'),
    SI_NO('release_status_cinema_only', 'Aviso de estreno solo en cines', 'false'),
    SI_NO('wait_for_quality', 'Esperar a saber la calidad antes de dibujar', 'false'),
  ] },
  { titulo: 'Calificación', ayuda: 'Fuentes de la calificación y su peso.', opciones: [
    SI_NO('score_out_of_10', 'Nota sobre 10', 'false'),
    { p: 'movie_weights', etiqueta: 'En películas', ayuda: 'Porcentaje de cada fuente; 0 = no cuenta.', tipo: 'pesos' },
    { p: 'tv_weights', etiqueta: 'En series', ayuda: 'Porcentaje de cada fuente; 0 = no cuenta.', tipo: 'pesos' },
    { p: 'rating_display_mode', etiqueta: 'Cómo se ve la nota', clasico: true, tipo: 'lista', opciones: [['0', 'Oculta'], ['1', 'Barra de notas'], ['2', 'Limpia'], ['3', 'Mínima'], ['4', 'Barra']], defecto: '1' },
  ] },
  { titulo: 'Diseño clásico', ayuda: 'Detalles del diseño Clásico.', clasico: true, opciones: [
    { p: 'badge_display_mode', etiqueta: 'Insignias de calidad', tipo: 'lista', opciones: [['0', 'Ocultas'], ['4', 'Muesca'], ['2', 'Fila de insignias'], ['5', 'Combinada'], ['1', 'Calidad y edad'], ['3', 'Solo edad']], defecto: '4' },
    { p: 'sash_badge_style', etiqueta: 'Estilo de la franja', tipo: 'lista', opciones: [['frosted', 'Esmerilado'], ['black', 'Negro'], ['silver', 'Negro con plata'], ['gold', 'Negro con oro']], defecto: 'frosted' },
    { p: 'top_gradient', etiqueta: 'Oscurecer arriba', tipo: 'lista', opciones: [['off', 'No'], ['low', 'Poco'], ['medium', 'Medio'], ['high', 'Mucho']], defecto: 'high' },
    { p: 'bottom_gradient', etiqueta: 'Oscurecer abajo', tipo: 'lista', opciones: [['off', 'No'], ['low', 'Poco'], ['medium', 'Medio'], ['high', 'Mucho']], defecto: 'high' },
    { p: 'primary_client', etiqueta: 'Pensado para', tipo: 'lista', opciones: [['stremio_tv_nuvio', 'Nuvio y TV'], ['stremio_desktop_web', 'Stremio en compu/web']], defecto: 'stremio_desktop_web' },
  ] },
];

/** Parámetros que el panel no deja tocar (los pone AIONexus o son llaves). */
const FIJOS = new Set(['tmdb_id', 'imdb_id', 'type']);
export const esLlaveArte = (k: string) => /key|token|secret|password/i.test(k);
export const PLANTILLA_BASE = 'tmdb_id={tmdb_id}&imdb_id={imdb_id}&type={type}&layout=pill&logo_language=es&sash_mode=notch';

/** Plantilla → pares editables (sin los fijos ni llaves). */
export const paresArte = (plantilla: string) => [...new URLSearchParams(plantilla)].filter(([k]) => !FIJOS.has(k) && !esLlaveArte(k));

/** Aplica el formulario: primero «Avanzado» (k=v por línea), luego los campos con nombre. */
export function aplicarArte(actual: string, cuerpo: Record<string, string>): string {
  const viejo = new URLSearchParams(actual || PLANTILLA_BASE);
  const q = new URLSearchParams();
  for (const k of ['tmdb_id', 'imdb_id', 'type']) q.set(k, viejo.get(k) ?? `{${k}}`);
  // Llaves que ya traía la plantilla: se conservan sin mostrarse.
  for (const [k, v] of viejo) if (esLlaveArte(k)) q.set(k, v);
  if (typeof cuerpo.avanzado === 'string') {
    for (const linea of cuerpo.avanzado.split(/\r?\n/)) {
      const i = linea.indexOf('=');
      const k = (i < 0 ? linea : linea.slice(0, i)).trim();
      if (!k || FIJOS.has(k) || esLlaveArte(k) || !/^[a-z0-9_]+$/i.test(k)) continue;
      q.set(k, i < 0 ? '' : linea.slice(i + 1).trim());
    }
  } else for (const [k, v] of viejo) if (!FIJOS.has(k) && !esLlaveArte(k)) q.set(k, v);
  for (const s of SECCIONES_ARTE) for (const o of s.opciones) {
    const v = cuerpo[`a|${o.p}`];
    if (v === undefined) continue;
    if (o.tipo === 'pesos') {
      const m = pesosDe(q.get(o.p)), antes = JSON.stringify([...m]);
      for (const [k] of FUENTES_NOTA) {
        const x = cuerpo[`pe|${o.p}|${k}`], n = Math.min(100, Math.max(0, Number(x) || 0)) / 100;
        if (x !== undefined && Math.abs(n - (m.get(k) ?? 0)) > 1e-6) m.set(k, Number(n.toFixed(4)));
      }
      if (JSON.stringify([...m]) !== antes) q.set(o.p, [...m].map(([k, n]) => `${k}:${n}`).join(','));
    } else if (o.tipo === 'casilla') q.set(o.p, v === '1' ? 'true' : 'false');
    else if (o.tipo === 'orden') q.set(o.p, ordenPastilla(q.get(o.p)).map(([k, a]) => (cuerpo[`pr|${k}`] !== undefined ? cuerpo[`pr|${k}`] === '1' : a) ? k : `-${k}`).join(','));
    else if (v.trim() === '') q.delete(o.p);
    else q.set(o.p, v.trim());
  }
  // Llaves {tmdb_id} y comas sin codificar: urlInterna reemplaza las llaves tal cual.
  return [...q].map(([k, v]) => `${k}=${encodeURIComponent(v).replace(/%7B/g, '{').replace(/%7D/g, '}').replace(/%2C/g, ',').replace(/%3A/g, ':')}`).join('&');
}
