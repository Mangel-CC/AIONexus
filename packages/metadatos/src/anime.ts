import { createWriteStream, readFileSync } from 'node:fs';
import { mkdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { createHash, randomUUID } from 'node:crypto';
import { setTimeout as pausa } from 'node:timers/promises';

export const hora = 3600000;
type Fichero = { nombre: string; url: string };
export type Grupo = {
  id: string; intervalo: number; archivos: Fichero[];
  sello?: (indice: number, manifiesto: any) => string;
  finalizar?: () => void;
  validarArchivo?: (ruta:string) => Promise<void>;
  aplicar: (leer: (indice: number) => string) => void | Promise<void>;
};
type Sello = { origen: string; contenido?: string; etag?: string; fecha?: string; bytes: number; modificado: number };
type Estado = { pausa?: number; siguiente: number; actualizado: number; sellos: Sello[]; fallo?: boolean };
const origen = (url: string) => createHash('sha256').update(url).digest('hex');

export function espera(valor: string | null, ahora: number) {
  if (!valor) return 0;
  const ms = /^\d+$/.test(valor) ? Number(valor)*1000 : Date.parse(valor)-ahora;
  return Number.isFinite(ms) ? Math.max(0, ms) : 0;
}

// Una sola cola por instalación. La caché previa también sirve si aún no tiene sellos.
export class Renovador {
  private vuelo?: Promise<void>;
  private cargados = new Set<string>();
  private estados = new Map<string,Estado>();
  private bloqueos = new Map<string,number>();
  constructor(private dir: string, private grupos: Grupo[], private reloj = Date.now, private intervalo = 1200) {}
  estado() {
    return this.grupos.map(({id}) => ({id, fecha:this.estados.get(id)?.actualizado || 0,
      fallo: !!this.estados.get(id)?.fallo, listo:this.cargados.has(id)}));
  }
  ejecutar() {
    return this.vuelo ??= this.ronda().finally(() => { this.vuelo = undefined; });
  }
  private async ronda() {
    if (this.grupos.every(g => this.cargados.has(g.id) && (this.estados.get(g.id)?.siguiente ?? 0) > this.reloj())) return;
    await mkdir(this.dir, { recursive:true });
    for (const g of this.grupos) {
      const ruta = join(this.dir, g.id + '.estado.json');
      if (!this.estados.has(g.id)) {
        let e: Estado = { siguiente:0, actualizado:0, sellos:[] };
        try {
          const previo = JSON.parse(await readFile(ruta,'utf8'));
          if (Array.isArray(previo.sellos) && Number.isFinite(previo.siguiente)) e = previo;
        } catch { /* primera carga */ }
        if (e.pausa && e.pausa > this.reloj()) {
          for (const a of g.archivos) this.bloqueos.set(new URL(a.url).origin,e.pausa);
        }
        this.estados.set(g.id,e);
      }
      const estado = this.estados.get(g.id)!;
      if (!this.cargados.has(g.id) && !(estado.fallo && estado.siguiente > this.reloj() && !estado.actualizado)) {
        try {
          if (g.validarArchivo) {
            const original = await stat(join(this.dir,g.archivos[0].nombre));
            if (!original.size) throw Error('vacío');
            this.cargados.add(g.id);
          } else await this.aplicar(g, g.archivos.map(a => join(this.dir,a.nombre)));
          estado.actualizado ||= Math.min(...(await Promise.all(g.archivos.map(a=>stat(join(this.dir,a.nombre))))).map(x=>x.mtimeMs));
        } catch { /* sin copia válida */ }
      }
    }
    for (const g of this.grupos) {
      const estado = this.estados.get(g.id)!;
      if (estado.siguiente > this.reloj() && (estado.fallo || this.cargados.has(g.id))) continue;
      const ruta = join(this.dir,g.id+'.estado.json');
      try { await this.actualizar(g,estado); }
      catch {
        estado.fallo = true;
        estado.siguiente = Math.max(estado.siguiente, this.reloj()+Math.min(hora,g.intervalo));
      }
      await writeFile(ruta+'.tmp',JSON.stringify(estado));
      await rename(ruta+'.tmp',ruta);
    }
    for (const g of this.grupos) g.finalizar?.();
  }
  private async aplicar(g: Grupo, rutas: string[]) {
    // Cada consumidor lee solo el archivo que está indexando.
    await g.aplicar(i => readFileSync(rutas[i], 'utf8'));
    this.cargados.add(g.id);
  }
  private async actualizar(g: Grupo, estado: Estado) {
    const inicio = this.reloj();
    const temporales = new Map<string,string>();
    const sellos: Sello[] = [];
    const rutas: string[] = [];
    try {
      for (const [i,a] of g.archivos.entries()) {
        const host = new URL(a.url).origin;
        const bloqueo = this.bloqueos.get(host) ?? 0;
        if (bloqueo > this.reloj()) { estado.siguiente = bloqueo; throw Error('pausa'); }
        const destino = join(this.dir,a.nombre);
        const previo = await stat(destino).catch(()=>null);
        const s = estado.sellos[i];
        const valido = this.cargados.has(g.id) && previo && s && s.origen === origen(a.url) &&
          s.bytes === previo.size && s.modificado === previo.mtimeMs;
        if (i > 0 && valido && g.sello) {
          const anterior = join(this.dir,g.archivos[0].nombre);
          const sello = g.sello(i,JSON.parse(readFileSync(rutas[0],'utf8')));
          if (sello && (anterior === rutas[0] || sello === g.sello(i,JSON.parse(readFileSync(anterior,'utf8'))))) {
            sellos.push(s); rutas.push(destino); continue;
          }
        }
        const headers: Record<string,string> = {};
        if (valido && s.etag) headers['If-None-Match'] = s.etag;
        else if (valido && s.fecha) headers['If-Modified-Since'] = s.fecha;
        if (this.intervalo) await pausa(this.intervalo);
        const r = await fetch(a.url,{headers,signal:AbortSignal.timeout(120000)});
        if (r.status === 304 && valido) { sellos.push(s); rutas.push(destino); continue; }
        if (r.status !== 200 || !r.body) {
          const ms = espera(r.headers.get('retry-after'),this.reloj());
          if (ms) { estado.pausa = estado.siguiente = this.reloj()+ms; this.bloqueos.set(host,estado.siguiente); }
          await r.body?.cancel();
          throw Error('descarga');
        }
        const tmp = destino+'.'+randomUUID()+'.tmp';
        temporales.set(destino,tmp);
        const hash = createHash('sha256');
        const medir = new Transform({transform(chunk, _, done) { hash.update(chunk); done(null,chunk); }});
        await pipeline(r.body as any, medir, createWriteStream(tmp,{flags:'wx'}));
        const nuevo = await stat(tmp);
        if (!nuevo.size || (previo && nuevo.size < previo.size*0.7)) throw Error('copia incompleta');
        const contenido = hash.digest('hex');
        const igual = valido && s.contenido === contenido;
        if (igual) {
          await rm(tmp);
          temporales.delete(destino);
        }
        sellos.push({origen:origen(a.url), contenido, bytes:nuevo.size, modificado:igual ? s.modificado : nuevo.mtimeMs,
          etag:r.headers.get('etag') || undefined,fecha:r.headers.get('last-modified') || undefined});
        rutas.push(igual ? destino : tmp);
      }
      if (temporales.size) {
        if (g.validarArchivo) await g.validarArchivo(rutas[0]);
        else await this.aplicar(g,rutas);
        for (const [destino,tmp] of temporales) await rename(tmp,destino);
        this.cargados.add(g.id);
        estado.actualizado = this.reloj();
      }
      Object.assign(estado,{sellos,fallo:false,siguiente:inicio+g.intervalo});
    } finally {
      for (const tmp of temporales.values()) await rm(tmp,{force:true});
    }
  }
}

// El planificador de streams ya fija la periodicidad. Serializar sus descargas sin cargar
// una segunda copia en memoria y usar el lector propio de cada formato antes de publicar.
interface FuenteStreams {
  id: string; filePath: string; url: string;
  refreshIntervalMs(): number;
  parse(ruta:string): AsyncIterable<unknown>;
}
const fuentes = new Map<string, Renovador>();
let cola = Promise.resolve();
export function renovarFuente(f: FuenteStreams) {
  let gestor = fuentes.get(f.filePath);
  if (!gestor) {
    gestor = new Renovador(dirname(f.filePath), [{
      id: 'Streams · '+f.id, intervalo:Math.max(1000,f.refreshIntervalMs()-300000), archivos:[{nombre:basename(f.filePath),url:f.url}],
      aplicar:()=>{}, validarArchivo:async ruta=>{
        let filas = 0;
        for await (const valor of f.parse(ruta)) if (valor) filas++;
        if (!filas) throw Error('Sin equivalencias');
      }
    }]);
    fuentes.set(f.filePath,gestor);
  }
  const tarea = cola.then(()=>gestor.ejecutar());
  cola = tarea.catch(()=>{});
  return tarea;
}
export const estadoFuentes = () => Array.from(fuentes.values()).flatMap(x=>x.estado());
