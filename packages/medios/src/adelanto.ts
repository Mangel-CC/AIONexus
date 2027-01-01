/**
 * Adelanto de pedazos HLS: mientras el reproductor ve uno, los siguientes ya se están bajando (varios a la vez y con
 * reintentos), así un bajón de la página no se nota. Solo listas terminadas (películas y episodios), nunca en vivo.
 * Todo queda en memoria, con tope, y se suelta al dejar de pedir.
 */
export interface Pedazo { estado: number; tipo: string; datos: Uint8Array }
export interface OpcionesAdelanto {
  /** Baja un pedazo entero; lanza si no se pudo. */
  bajar: (url: string, cab: Record<string, string>, señal: AbortSignal) => Promise<Pedazo>;
  adelante?: number; aLaVez?: number; maxBytes?: number; vidaMs?: number; intentos?: number; esperaMs?: number;
}

export function pedazosDe(texto: string, base: string): string[] {
  if (!/^#EXT-X-ENDLIST/m.test(texto) || !/^#EXTINF/m.test(texto) || /^#EXT-X-BYTERANGE/m.test(texto)) return [];
  return texto.split(/\r?\n/).filter((l) => l.trim() && !l.startsWith('#')).map((l) => new URL(l.trim(), base).toString());
}

export class Adelanto {
  private listas: string[][] = [];
  private lugar = new Map<string, { lista: string[]; i: number }>();
  private listos = new Map<string, { t: number; p: Pedazo }>();
  private bajando = new Map<string, Promise<Pedazo>>();
  private cola: { url: string; cab: Record<string, string> }[] = [];
  private bytes = 0;
  private activos = 0;
  private limpieza: NodeJS.Timeout | null = null;
  constructor(private o: OpcionesAdelanto) {}

  get enMemoria() { return this.bytes; }

  anotar(lista: string[]) {
    if (lista.length < 2) return;
    this.listas.push(lista);
    lista.forEach((u, i) => this.lugar.set(u, { lista, i }));
    if (this.listas.length > 40) for (const u of this.listas.shift()!) if (!this.listas.includes(this.lugar.get(u)?.lista ?? [])) this.lugar.delete(u);
  }

  conoce(url: string) { return this.lugar.has(url); }

  /** El pedazo pedido (de memoria si ya llegó) y, por detrás, los que siguen. */
  async pedir(url: string, cab: Record<string, string>): Promise<Pedazo> {
    const l = this.lugar.get(url)!;
    const p = this.tomar(url) ?? this.bajar(url, cab);
    // Tras un salto, lo que esperaba turno ya no hace falta.
    this.cola = this.cola.filter((x) => this.lugar.get(x.url)?.lista !== l.lista);
    for (const u of l.lista.slice(l.i + 1, l.i + 1 + (this.o.adelante ?? 6))) if (!this.listos.has(u) && !this.bajando.has(u)) this.cola.push({ url: u, cab });
    this.seguir();
    return p;
  }

  private tomar(url: string): Pedazo | undefined {
    const g = this.listos.get(url);
    if (g) g.t = Date.now();
    return g?.p;
  }

  private bajar(url: string, cab: Record<string, string>): Promise<Pedazo> {
    const ya = this.bajando.get(url);
    if (ya) return ya;
    const v = (async () => {
      for (let n = 1; ; n++) {
        try { return await this.o.bajar(url, cab, AbortSignal.timeout(this.o.esperaMs ?? 20e3)); } catch (e) {
          if ((e as any)?.definitivo || n >= (this.o.intentos ?? 3)) throw e;
          await new Promise((ok) => setTimeout(ok, 300 * n));
        }
      }
    })().then((p) => { this.guardar(url, p); return p; }).finally(() => this.bajando.delete(url));
    v.catch(() => {});
    this.bajando.set(url, v);
    return v;
  }

  private seguir() {
    while (this.activos < (this.o.aLaVez ?? 3) && this.cola.length) {
      const { url, cab } = this.cola.shift()!;
      if (this.listos.has(url) || this.bajando.has(url)) continue;
      this.activos++;
      void this.bajar(url, cab).catch(() => {}).finally(() => { this.activos--; this.seguir(); });
    }
  }

  private guardar(url: string, p: Pedazo) {
    this.quitar(url);
    this.listos.set(url, { t: Date.now(), p });
    this.bytes += p.datos.length;
    for (const [u] of [...this.listos].sort((a, b) => a[1].t - b[1].t)) { if (this.bytes <= (this.o.maxBytes ?? 96e6)) break; this.quitar(u); }
    this.limpieza ??= setInterval(() => {
      const viejo = Date.now() - (this.o.vidaMs ?? 180e3);
      for (const [u, x] of this.listos) if (x.t < viejo) this.quitar(u);
      if (!this.listos.size) { clearInterval(this.limpieza!); this.limpieza = null; }
    }, 30e3).unref();
  }

  private quitar(url: string) {
    const g = this.listos.get(url);
    if (g) { this.bytes -= g.p.datos.length; this.listos.delete(url); }
  }
}
