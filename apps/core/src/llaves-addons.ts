/**
 * Revisión de las llaves que los addons generales llevan en su enlace. Con la llave rechazada, el addon queda en pausa
 * (no se consulta ni se muestran sus versiones guardadas) y el panel lo avisa. Se vuelve a mirar cada 6 h.
 */
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { llavesTorbox, probarServicio, probarTorbox, type DatosServicio } from '@aionexus/streams';

export interface AddonConEnlace { id: string; nombre: string; url: string }
export interface ServicioGuardado { id: string; nombre: string; datos: DatosServicio; general: boolean }
export interface OpcionesLlaves {
  archivo: string;
  addons(): AddonConEnlace[];
  /** Llave general de TorBox, si hay. */
  general(): string | undefined;
  /** Servicios configurados (los generales y los de cada cuenta). */
  servicios?(): ServicioGuardado[];
  /** Cambió la llave de un addon: lo guardado de su servidor ya no abre. */
  alCambiar(servidor: string): void;
  log(o: object, m: string): void;
  probar?: (llave: string) => Promise<boolean | null>;
  probarServicio?: (id: string, d: DatosServicio) => Promise<boolean | null>;
  ahora?: () => number;
}
interface Estado { llaves: Record<string, { ok: boolean; t: number }>; addons: Record<string, string> }
const huella = (s: string) => createHash('sha256').update(s).digest('hex').slice(0, 24);
const huellaServicio = (id: string, d: DatosServicio) => (id === 'torbox' ? huella(d.apiKey) : huella(id + JSON.stringify(d)));
const servidorDe = (url: string) => { try { return new URL(url).hostname.toLowerCase(); } catch { return ''; } };
export const CADA = 6 * 3600e3;

export class LlavesAddons {
  private e: Estado = { llaves: {}, addons: {} };
  private enCurso: Promise<void> | null = null;
  constructor(private o: OpcionesLlaves) {
    try { const v = JSON.parse(fs.readFileSync(o.archivo, 'utf8')); this.e = { llaves: v.llaves ?? {}, addons: v.addons ?? {} }; } catch { /* primera vez */ }
  }
  private ahora() { return (this.o.ahora ?? Date.now)(); }
  private rechazada(llave: string) { return this.e.llaves[huella(llave)]?.ok === false; }
  /** Addons en pausa porque TorBox no acepta su llave. */
  enPausa(): AddonConEnlace[] { return this.o.addons().filter((a) => llavesTorbox(a.url).some((k) => this.rechazada(k))); }
  pausado(id: string): boolean { return this.enPausa().some((a) => a.id === id); }
  generalRechazada(): boolean { const g = this.o.general(); return !!g && this.rechazada(g); }
  /** Lo último que contestó un servicio: true, false o null (sin comprobar). */
  estadoServicio(id: string, d: DatosServicio): boolean | null { return this.e.llaves[huellaServicio(id, d)]?.ok ?? null; }
  /** Servicios generales que rechazan sus datos. */
  serviciosRechazados(): ServicioGuardado[] { return (this.o.servicios?.() ?? []).filter((s) => s.general && this.estadoServicio(s.id, s.datos) === false); }
  /** Pregunta al servicio y recuerda la respuesta. */
  async comprobar(id: string, d: DatosServicio): Promise<boolean | null> {
    const ok = await (this.o.probarServicio ?? probarServicio)(id, d);
    if (ok != null) { this.e.llaves[huellaServicio(id, d)] = { ok, t: this.ahora() }; this.escribir(); }
    return ok;
  }
  /** El enlace de un addon cambió de llave: fuera lo guardado de su servidor. */
  enlaceCambiado(url: string) { this.o.alCambiar(servidorDe(url)); }
  /** Filtro de versiones guardadas: fuera las de un servidor en pausa (si no lo usa también otro addon que sí sirve). */
  filtro(): (s: any) => boolean {
    const malos = new Set(this.enPausa().map((a) => servidorDe(a.url)));
    if (!malos.size) return () => true;
    const pausados = new Set(this.enPausa().map((a) => a.id));
    for (const a of this.o.addons()) if (!pausados.has(a.id)) malos.delete(servidorDe(a.url));
    return (s) => !malos.has(servidorDe(String(s?.url ?? '')));
  }
  revisar(forzar = false): Promise<void> { return (this.enCurso ??= this.hacer(forzar).finally(() => { this.enCurso = null; })); }
  private async hacer(forzar: boolean) {
    const addons = this.o.addons().map((a) => ({ ...a, llaves: llavesTorbox(a.url) })).filter((a) => a.llaves.length);
    const general = this.o.general();
    const servicios = (this.o.servicios?.() ?? []).filter((s) => s.id !== 'torbox' || !s.general);
    const antes = new Set(this.enPausa().map((a) => a.id));
    for (const k of new Set([...addons.flatMap((a) => a.llaves), ...(general ? [general] : [])])) {
      const h = huella(k), previo = this.e.llaves[h];
      if (!forzar && previo && this.ahora() - previo.t < CADA) continue;
      const ok = await (this.o.probar ?? probarTorbox)(k);
      if (ok != null) this.e.llaves[h] = { ok, t: this.ahora() }; // sin respuesta clara se conserva lo que se sabía
    }
    for (const s of servicios) {
      const previo = this.e.llaves[huellaServicio(s.id, s.datos)];
      if (!forzar && previo && this.ahora() - previo.t < CADA) continue;
      if (await this.comprobar(s.id, s.datos) === false && previo?.ok !== false) this.o.log({ servicio: s.nombre }, 'servicio: datos rechazados');
    }
    for (const a of addons) {
      const h = huella([...a.llaves].sort().join()), previa = this.e.addons[a.id];
      this.e.addons[a.id] = h;
      if (previa && previa !== h) this.o.alCambiar(servidorDe(a.url));
      const mala = a.llaves.some((k) => this.rechazada(k));
      if (mala !== antes.has(a.id)) this.o.log({ addon: a.nombre }, mala ? 'llave de addon rechazada: en pausa' : 'llave de addon aceptada: activo');
    }
    const vivas = new Set([...addons.flatMap((a) => a.llaves), ...(general ? [general] : [])].map(huella).concat((this.o.servicios?.() ?? []).map((s) => huellaServicio(s.id, s.datos)))), ids = new Set(addons.map((a) => a.id));
    for (const h of Object.keys(this.e.llaves)) if (!vivas.has(h)) delete this.e.llaves[h];
    for (const i of Object.keys(this.e.addons)) if (!ids.has(i)) delete this.e.addons[i];
    this.escribir();
  }
  private escribir() {
    const tmp = this.o.archivo + '.tmp'; fs.writeFileSync(tmp, JSON.stringify(this.e), { mode: 0o600 }); fs.renameSync(tmp, this.o.archivo);
  }
}
