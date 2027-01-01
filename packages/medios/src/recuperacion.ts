export interface Opcion {
  url: string; altura: number; estimado?: number; bytes?: number; nombre?: string;
  archivo?: string; etag?: string; nombreServidor?: string; externo?: boolean;
}
export interface Plan {
  video: string; reglas: string; opciones: Opcion[]; fijada?: boolean;
}
export interface Apertura {
  reglas: string; range?: string;
  lista?: (url: string, signal: AbortSignal) => Promise<string | undefined>;
  anotar: (evento: string) => void;
}

export function opcion(s: any): Opcion {
  return { url: s.url, altura: 0, nombre: s.behaviorHints?.filename, estimado: Number(s.behaviorHints?.videoSize) || undefined };
}

/** Usa la lista completa y la selección de Auto. Solo versiones ya filtradas con pistas leídas.
 * No inferir el audio de un título, de subtítulos ni del orden del formateador. */
export function reservas(todos: any[], visibles: any[], datos: Map<string, { audio: string[]; resolucion: string }>) {
  const candidatas = todos.flatMap(s => {
    const d = datos.get(s.url);
    if (/\.m3u8(?:$|[?#])/i.test(s.url) || !d?.audio[0] || /^(und|unknown)$/i.test(d.audio[0]) || s.behaviorHints?.proxyHeaders || s.esHls || !/^https?:\/\//i.test(s.url)) return [];
    const altura = /4k/i.test(d.resolucion) ? 2160 : Number(/^\d{3,4}/.exec(d.resolucion)?.[0]);
    if (!altura) return [];
    return [{ s, altura, idioma: d.audio[0], pistas: d.audio }];
  });
  for (const { s, altura, idioma, pistas } of candidatas) {
    if (!visibles.includes(s)) continue;
    const vistos = new Set([s.url]);
    const otras = candidatas.filter(x => {
      if (x.idioma !== idioma || !pistas.every(l => x.pistas.includes(l)) || vistos.has(x.s.url)) return false;
      vistos.add(x.s.url);
      return true;
    }).sort((a,b) => Math.abs(a.altura - altura) - Math.abs(b.altura - altura));
    if (otras.length) s._reservas = [ { s, altura }, ...otras.slice(0, 2) ].map(x => ({ ...opcion(x.s), altura: x.altura }));
  }
}

export class Fallo extends Error {
  constructor(public codigo: string, public espera = 0) { super(codigo); }
}

/** Reutiliza la respuesta de bytes=0-0. La longitud parcial no es la del archivo. */
export function validar(r: Response, x: Opcion, lista: boolean) {
  if (!r.ok) {
    const valor = r.headers.get('retry-after');
    const espera = valor && (Number(valor) * 1000 || Date.parse(valor) - Date.now());
    throw new Fallo(`HTTP ${r.status}`, Math.max(0, Number(espera) || 0));
  }
  const tipo = r.headers.get('content-type') ?? '';
  if (/html|json|xml|^text\//i.test(tipo) && !(lista && /^text\/plain/i.test(tipo))) throw new Fallo('MIME');
  if (lista) return;
  const disposicion = r.headers.get('content-disposition') ?? '';
  // El nombre del catálogo es orientativo. Comparamos exclusivamente respuestas
  // del servidor, incluyendo la variante UTF-8 de Content-Disposition.
  const extendido = /(?:^|;)\s*filename\*=UTF-8'[^']*'([^;]+)/i.exec(disposicion);
  const simple = /(?:^|;)\s*filename=(?:"([^"]+)"|([^;]+))/i.exec(disposicion);
  let nombre = (extendido?.[1] ?? simple?.[1] ?? simple?.[2])?.trim();
  if (nombre) {
    try { nombre = decodeURIComponent(nombre); } catch { /* % literal */ }
    nombre = nombre.normalize('NFC');
    if (x.nombreServidor && x.nombreServidor !== nombre) throw new Fallo('FILE');
  }
  const rango = /^bytes 0-0\/(\d+)$/i.exec(r.headers.get('content-range') ?? '');
  const largo = Number(rango?.[1] ?? r.headers.get('content-length'));
  const etag = r.headers.get('etag');
  // La ficha puede redondear el tamaño o indicar el total del paquete.
  // Solo los bytes observados en el servidor sirven para exigir igualdad al reanudar.
  if (![200,206].includes(r.status) || r.headers.get('content-length') === '0' || (r.status === 206 && !rango))
    throw new Fallo('MIME');
  if ((x.bytes && largo !== x.bytes)
    || (x.etag && x.etag !== etag)) throw new Fallo('FILE');
  if (nombre) x.nombreServidor = nombre;
  if (largo) x.bytes = largo;
  if (etag?.startsWith('"')) x.etag = etag;
}

type Resultado = { destino: string; titulo: string | null; lista?: string; directo?: boolean } | null;

export class Recuperacion {
  private colas = new Map<string, Promise<Resultado>>();
  private activas = new Map<string, Promise<Resultado>>();
  private caidas = new Map<string, { hasta: number; directo: boolean }>();

  ejecutar(grupo: string, clave: string, tarea: (signal: AbortSignal) => Promise<Resultado>) {
    const activa = this.activas.get(clave);
    if (activa) return activa;
    const signal = AbortSignal.timeout(30000);
    const fin = new Promise<null>(ok => signal.addEventListener('abort', () => ok(null), { once: true }));
    const anterior = this.colas.get(grupo);
    const turno = Promise.resolve(anterior).catch(() => null).then(() => signal.aborted ? null : Promise.race([fin, tarea(signal)]))
      .finally(() => {
        if (this.colas.get(grupo) === turno) this.colas.delete(grupo);
        this.activas.delete(clave);
      });
    this.colas.set(grupo, turno);
    this.activas.set(clave, turno);
    return Promise.race([turno, fin]);
  }

  async intentar(plan: Plan, perfil: string, a: Apertura, signal: AbortSignal,
    abrir: (x: Opcion, renovar: boolean, signal: AbortSignal) => Promise<NonNullable<Resultado>>): Promise<Resultado> {
    const inicio = !a.range || /^bytes=0-\d*$/i.test(a.range);
    const cambiar = inicio && !plan.fijada && plan.reglas === a.reglas;
    const opciones = plan.opciones.slice(0, cambiar ? 3 : 1);
    const origen = opciones[0];
    let fallo = false, directo = false;
    // Dejar margen al final para entregar el enlace aunque una reserva se agote.
    const fin = Date.now() + 29000;
    for (const x of opciones) {
      const k = perfil + '\n' + x.url;
      const caida = this.caidas.get(k);
      if (caida && caida.hasta > Date.now()) {
        if (x === origen) directo = caida.directo;
        continue;
      }
      let incompatible = false;
      for (let i = 0; i < (x === origen ? 2 : 1); i++) {
        if (signal.aborted) return null;
        const margen = fin - Date.now();
        if (margen <= 0) break;
        const intento = AbortSignal.any([signal, AbortSignal.timeout(Math.min(14000, margen))]);
        try {
          const r = await abrir(x, i > 0, intento);
          intento.throwIfAborted();
          if (x !== origen) a.anotar(`Cambio de fuente · #${opciones.indexOf(x) + 1} · ${origen.altura}p → ${x.altura}p`);
          else if (fallo) a.anotar('Enlace renovado');
          plan.opciones = [x];
          plan.fijada = true;
          return r;
        } catch (e) {
          fallo = true;
          const http = e instanceof Error && /^TorBox (HTTP \d{3})$/.exec(e.message);
          const f = e instanceof Fallo ? e : new Fallo(http ? http[1] : intento.aborted ? 'TIME' : 'NET');
          a.anotar(`Falló el enlace · ${f.codigo}`);
          if (signal.aborted) return null;
          if (f.codigo === 'FILE' || f.codigo === 'HTTP 404' || f.codigo === 'HTTP 410') incompatible = true;
          if (!i && x === origen && !f.espera && f.codigo !== 'HTTP 429') continue;
          if (this.caidas.size >= 5000) this.caidas.delete(this.caidas.keys().next().value!);
          // El reproductor puede abrir un addon que rechaza la comprobación del
          // servidor. Nunca redirigir un identificador interno ni mezclar archivos.
          const entregar = !!(x.externo && !incompatible && !f.espera && /^(NET|TIME|MIME|HTTP (403|405|406|416|5\d\d))$/.test(f.codigo));
          if (x === origen) directo = entregar;
          this.caidas.set(k, { hasta: Date.now() + Math.max(30000, f.espera), directo: entregar });
          break;
        }
      }
    }
    if (directo && !a.lista) {
      plan.opciones = [origen];
      plan.fijada = true;
      return { destino: origen.url, titulo: null, directo: true };
    }
    return null;
  }
}
