import { espera, hora } from './anime.js';
import { consultarSerie, descubrirAnime } from './latino.js';

const dia = 24 * hora;
/** Con más fallos que esta parte de las series, la lista saldría incompleta y se conserva la anterior. */
const FALLOS = 0.25;
/** Popularidad mínima en TMDB: por debajo son sobre todo microcortos sin versiones. */
const POPULARIDAD = 4;
const fecha = (ms: number) => new Date(ms).toISOString().slice(0, 10);

// Una fecha de calendario sin hora no confirma que el episodio ya esté disponible hoy.
function instante(valor: unknown) {
  if (typeof valor !== 'string' || !/^\d{4}-\d\d-\d\d(?:T|$)/.test(valor)) return NaN;
  return Date.parse(valor.length === 10 ? valor + 'T23:59:59.999Z' : valor);
}

type Episodio = { season_number: number; episode_number: number; air_date: string };
export type Detalle = {
  external_ids?: { imdb_id?: string };
  last_episode_to_air?: Episodio | null;
  next_episode_to_air?: Episodio | null;
  seasons?: { season_number: number; episode_count: number }[];
};
export type Emision = { temporada: number; episodio: number; fecha: string; emitido?: boolean };
type Fechas = (id: string, detalle: Detalle) => Promise<Emision[]>;
type Serie = { id: number; name: string; popularity?: number; imdbId?: string; estreno: number; referencia?: { detalle: Detalle; hasta: number } };
type Estado = { siguiente: number; lista?: Serie[]; enCurso?: Promise<Serie[]> };

function ultimas(d: Detalle): Emision[] {
  return [d.last_episode_to_air, d.next_episode_to_air].flatMap(e => e ? [{
    temporada: e.season_number, episodio: e.episode_number, fecha: e.air_date,
  }] : []);
}

export function catalogoEstrenos(ahora = () => Date.now()) {
  const listas = new Map<string, Estado>();
  let pausa = 0;
  // Los idiomas comparten el límite de red, aunque cada uno conserva sus propios títulos.
  let cola = Promise.resolve();

  async function armar(llave: string, idioma: string, anterior: Serie[] = [], fechas?: Fechas) {
    const hoy = ahora();
    if (pausa > hoy) throw new Error('Catálogo de anime en pausa');
    const desde = Date.parse(fecha(hoy - 14 * dia));
    const candidatos = await descubrirAnime(llave, idioma, {
      'air_date.gte': fecha(desde), 'air_date.lte': fecha(hoy + 7 * dia), include_adult: 'false',
    });
    // Con calendario externo, las fechas se vuelven a pedir, pero el id y la
    // numeración de temporadas de la última lista sirven durante un día.
    const referencias = new Map(anterior.map(s => [s.id, s.referencia]));
    const orden = new Map<string, Serie>();
    const series = [...candidatos.values()].filter(x => !(x.popularity < POPULARIDAD));
    const previas = new Map(anterior.map(s => [s.id, s]));
    let fallos = 0;
    for (let i = 0; i < series.length; i += 3) {
      const lote = await Promise.allSettled(series.slice(i, i + 3).map(async x => {
        const previa = referencias.get(x.id);
        const reutilizar = fechas && previa && previa.hasta > hoy ? previa : undefined;
        const d: Detalle = reutilizar?.detalle ?? await consultarSerie(llave, idioma, `tv/${x.id}`, { append_to_response: 'external_ids' });
        if (!d || !('last_episode_to_air' in d || 'next_episode_to_air' in d || d.seasons)) throw new Error('Detalle de serie inválido');
        const imdb = d.external_ids?.imdb_id;
        const imdbId = imdb && /^tt\d+$/.test(imdb) ? imdb : undefined;
        const cuenta = (e: Emision) => e.temporada > 0 && e.episodio > 0 && e.emitido !== false;
        let episodios = fechas && imdbId ? await fechas(imdbId, d) : [];
        // El calendario no conoce todas las series o puede haberse quedado atrás. Si no trae un episodio
        // reciente ni uno futuro, decide TMDB; si trae uno futuro, todavía no se emite.
        const propias = episodios.some(e => cuenta(e) && instante(e.fecha) >= desde);
        if (!propias) {
          episodios = ultimas(d);
          // Si TMDB ya avanzó al episodio de hoy sin informar la hora, recuperar el anterior.
          const ultimo = d.last_episode_to_air;
          if (ultimo && instante(ultimo.air_date) > hoy && ultimo.season_number > 0) {
            const anterior = d.seasons?.filter(t => t.season_number > 0 && t.season_number < ultimo.season_number)
              .sort((a,b) => b.season_number - a.season_number)[0];
            const numero = ultimo.episode_number > 1 ? ultimo.season_number : anterior?.season_number;
            if (!numero) return;
            const temporada = await consultarSerie(llave, idioma, `tv/${x.id}/season/${numero}`, {});
            if (!Array.isArray(temporada?.episodes)) throw new Error('Temporada inválida');
            for (const e of temporada.episodes) episodios.push({ temporada: numero, episodio: e.episode_number, fecha: e.air_date });
          }
        }
        let estreno = -Infinity;
        for (const e of episodios) {
          const t = instante(e.fecha);
          if (cuenta(e) && t >= desde && t <= hoy && t > estreno) estreno = t;
        }
        if (!Number.isFinite(estreno)) return;
        const clave = imdbId ?? `tmdb:${x.id}`;
        const referencia = fechas ? reutilizar ?? { detalle: {
          external_ids: d.external_ids, seasons: d.seasons, last_episode_to_air: d.last_episode_to_air,
          next_episode_to_air: d.next_episode_to_air,
        }, hasta: hoy + (propias ? dia : 6 * hora) } : undefined;
        const anterior = orden.get(clave);
        if (!anterior || estreno > anterior.estreno || estreno === anterior.estreno && (x.popularity || 0) > (anterior.popularity || 0))
          orden.set(clave, { ...x, imdbId, estreno, referencia });
      }));
      for (const [n, r] of lote.entries()) {
        if (r.status === 'fulfilled') continue;
        // Una pausa pedida por la fuente detiene todo; un fallo suelto solo deja esa serie como estaba.
        if (r.reason?.retryAfter || /HTTP 429/.test(r.reason?.message) || ++fallos > series.length * FALLOS) throw r.reason;
        const previa = previas.get(series[i + n].id);
        if (previa && previa.estreno >= desde) orden.set(previa.imdbId ?? `tmdb:${previa.id}`, previa);
      }
    }
    return [...orden.values()].sort((a,b) => b.estreno - a.estreno || (b.popularity || 0) - (a.popularity || 0) || a.id - b.id);
  }

  function aplazar(error: any) {
    const t = ahora();
    pausa = Math.max(pausa, t + espera(error?.retryAfter, t));
  }

  return function obtener(llave: string | undefined, idioma: string, fechas?: Fechas, esperar = false): Promise<Serie[]> {
    if (!llave) return Promise.resolve([]);
    const estado: Estado = listas.get(idioma) ?? { siguiente: 0 };
    const t = ahora();
    if (!estado.enCurso && t >= Math.max(estado.siguiente, pausa)) {
      listas.set(idioma, estado);
      estado.siguiente = t + hora;
      const tarea = cola.then(() => armar(llave, idioma, estado.lista, fechas)).then(lista => {
        if (!lista.length) return estado.lista ?? [];
        estado.lista = lista;
        return lista;
      }).catch(error => {
        aplazar(error);
        if (estado.lista) return estado.lista;
        throw error;
      }).finally(() => { estado.enCurso = undefined; });
      estado.enCurso = tarea;
      cola = tarea.then(() => {}, () => {});
    }
    if (estado.enCurso && (esperar || !estado.lista)) return estado.enCurso;
    if (!estado.lista) return Promise.reject(new Error('Catálogo de anime en pausa'));
    return Promise.resolve(estado.lista);
  };
}

export const animeConEpisodio = catalogoEstrenos();
