import { CacheDisco, type OpcionesCache } from '@aionexus/cache';

/**
 * Lista final de versiones de cada perfil y título (ya revisada, ordenada y con su texto), en disco. Como la
 * «final_cache» de AIOProxy: se entrega lo guardado y lo nuevo se calcula por detrás para la próxima vez.
 * Se guarda antes de envolver los enlaces: al entregarla se envuelven otra vez.
 */
export const VIDA_FINAL = 7 * 86400e3;
/** Los enlaces web directos caducan: pasado este tiempo no se entregan desde lo guardado. */
export const VIDA_DIRECTOS = 30 * 60e3;

export interface Entrega<T> { streams: T[]; origen: 'nuevo' | 'guardado'; edad?: number }
export interface OpcionesEntrega<T> {
  /** Cuánto se espera a lo recién calculado cuando ya hay algo guardado. */
  esperaMs: number;
  /** Versión que caduca pronto (enlace web directo). */
  caduca: (s: T) => boolean;
  alError?: (e: any) => void;
}

export class ListasFinales<T = any> {
  private cache: CacheDisco<T[]>;
  private enCurso = new Map<string, Promise<T[]>>();
  private ahora: () => number;
  /** Versiones que ya no abren aunque la lista siga vigente (addon con la llave rechazada). */
  filtro: () => (s: T) => boolean = () => () => true;
  constructor(ruta: string, o: { maximo?: number; ahora?: () => number; cifrador?: OpcionesCache['cifrador'] } = {}) {
    this.ahora = o.ahora ?? Date.now;
    this.cache = new CacheDisco<T[]>(ruta, { vida: VIDA_FINAL, maximo: o.maximo ?? 5000, ahora: this.ahora, cifrador: o.cifrador });
  }
  /** Lo guardado que todavía sirve, o undefined si no hay nada que entregar. */
  obtener(clave: string, caduca: (s: T) => boolean): { valor: T[]; edad: number } | undefined {
    const g = this.cache.obtener(clave);
    if (!g) return undefined;
    const edad = this.ahora() - g.t;
    const valor = (edad > VIDA_DIRECTOS ? g.valor.filter((s) => !caduca(s)) : g.valor).filter(this.filtro());
    return valor.length ? { valor, edad } : undefined;
  }
  /** Una lista vacía no se guarda: suele ser un servicio caído, y taparía lo que sí se encontró antes. */
  guardar(clave: string, streams: T[]): void { if (streams.length) this.cache.guardar(clave, streams); }

  /**
   * Con algo guardado: lo nuevo si llega dentro de `esperaMs` y, si no, lo guardado (lo nuevo queda para la próxima).
   * Sin nada guardado se espera a lo nuevo. Pedidos iguales a la vez comparten el mismo cálculo.
   */
  async entregar(clave: string, calcular: () => Promise<T[]>, o: OpcionesEntrega<T>): Promise<Entrega<T>> {
    const previo = this.obtener(clave, o.caduca);
    if (previo && o.esperaMs <= 0) {
      // Entrega inmediata: el cálculo empieza después de contestar (recién arrancado ocuparía el proceso varios segundos).
      setTimeout(() => { this.calcularUna(clave, calcular).catch((e) => o.alError?.(e)); }, 250).unref();
      return { streams: previo.valor, origen: 'guardado', edad: previo.edad };
    }
    const trabajo = this.calcularUna(clave, calcular);
    if (!previo) return { streams: await trabajo, origen: 'nuevo' };
    let reloj: NodeJS.Timeout | undefined;
    const nuevo = await Promise.race([
      trabajo.catch((e) => { o.alError?.(e); return null; }),
      new Promise<null>((ok) => { reloj = setTimeout(() => ok(null), o.esperaMs); }),
    ]);
    clearTimeout(reloj);
    return nuevo?.length ? { streams: nuevo, origen: 'nuevo' } : { streams: previo.valor, origen: 'guardado', edad: previo.edad };
  }
  private calcularUna(clave: string, calcular: () => Promise<T[]>): Promise<T[]> {
    let trabajo = this.enCurso.get(clave);
    if (!trabajo) {
      trabajo = calcular().then((s) => { this.guardar(clave, s); return s; }).finally(() => this.enCurso.delete(clave));
      this.enCurso.set(clave, trabajo);
    }
    return trabajo;
  }
  depurar(sirve: (s: T) => boolean): number { return this.cache.depurar(sirve); }
  cerrar(): void { this.cache.cerrar(); }
}

/** Cada cuánto se repite la búsqueda completa: estrenos 20 min, lo de este año o el anterior 1 h (películas), lo demás 6 h. */
export function renovarCada(tipo: string, edadMs: number | null): number {
  if (edadMs == null) return 30 * 60e3;
  if (edadMs < 2 * 86400e3) return 20 * 60e3;
  if (tipo === 'movie' && edadMs < 365 * 86400e3) return 3600e3;
  return 6 * 3600e3;
}

/** Turnos parejos entre perfiles hasta el tope: el primero de cada uno, luego el segundo… */
export function repartir<T>(listas: T[][], tope: number): T[] {
  const out: T[] = [];
  for (let i = 0; out.length < tope && listas.some((l) => i < l.length); i++)
    for (const l of listas) if (i < l.length && out.length < tope) out.push(l[i]);
  return out;
}

/** Fecha y hora en la zona del servicio, para la ventana nocturna. */
export function horaLocal(t: number, zona: string): { dia: string; hora: number } {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: zona, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' })
    .formatToParts(t).map((x) => [x.type, x.value]));
  return { dia: `${p.year}-${p.month}-${p.day}`, hora: Number(p.hour) };
}
