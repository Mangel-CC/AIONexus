import { createHash, randomBytes } from 'node:crypto';
import { abrirBase } from '@aionexus/sqlite';
import type { Cifrador } from '@aionexus/cifrado';
import { descargarImagen } from '@aionexus/arte';
import { dibujar, seleccion, type Origen } from './render.js';
import type { Portada } from './opciones.js';

interface Opciones {
  ruta: string;
  cifrador: Cifrador;
  origen(perfil: string): Origen | undefined;
  ahora?: () => number;
  intervalo?: number;
  maxBytes?: number;
}
interface Fila {
  id: string; perfil: string; config: Buffer; revision: number; firma: string | null;
  datos: Buffer | null; tipo: string; etag: string; proxima: number;
}
export interface Imagen { datos: Buffer; tipo: string; etag: string }
export class Portadas {
  private db;
  private pendientes = new Map<string,Promise<Imagen | null>>();
  private fotos = new Map<string,ReturnType<typeof descargarImagen>>();
  private olvido?: NodeJS.Timeout;
  private ahora;
  private max;
  constructor(private o: Opciones) {
    this.ahora = o.ahora ?? Date.now;
    this.max = o.maxBytes ?? 256 * 1024 * 1024;
    this.db = abrirBase(o.ruta);
    this.db.exec(`CREATE TABLE IF NOT EXISTS portadas (
      id TEXT PRIMARY KEY, perfil TEXT NOT NULL, config BLOB NOT NULL, revision INTEGER DEFAULT 1,
      firma TEXT, datos BLOB, tipo TEXT, etag TEXT, proxima INTEGER DEFAULT 0, uso INTEGER DEFAULT 0);
      CREATE INDEX IF NOT EXISTS portadas_perfil ON portadas(perfil);`);
    this.recortar(0);
  }
  private recortar(reserva: number, salvo = '') {
    let total = (this.db.prepare('SELECT coalesce(sum(length(datos)),0) n FROM portadas WHERE id<>?').get(salvo) as any).n;
    if (total + reserva <= this.max) return;
    const filas = this.db.prepare('SELECT id,length(datos) n FROM portadas WHERE datos IS NOT NULL AND id<>? ORDER BY uso').all(salvo) as { id:string; n:number }[];
    for (const f of filas) {
      this.db.prepare('UPDATE portadas SET datos=NULL, firma=NULL, proxima=0 WHERE id=?').run(f.id);
      total -= f.n;
      if (total + reserva <= this.max) break;
    }
  }
  listar(perfil: string) {
    const filas = this.db.prepare('SELECT id,config,revision FROM portadas WHERE perfil=? ORDER BY rowid DESC').all(perfil) as Fila[];
    return filas.map(f => ({ id:f.id, revision:f.revision, portada: this.leer(f) }));
  }
  private leer(f: Fila): Portada { return JSON.parse(this.o.cifrador.descifrar(f.config)); }
  guardar(perfil: string, portada: Portada, id?: string) {
    const config = this.o.cifrador.cifrar(JSON.stringify(portada));
    if (id) {
      const r = this.db.prepare('UPDATE portadas SET config=?, revision=revision+1, proxima=0 WHERE perfil=? AND id=?').run(config,perfil,id);
      if (!r.changes) throw Error('Portada desconocida.');
      return id;
    }
    const nuevo = randomBytes(24).toString('base64url');
    this.db.prepare('INSERT INTO portadas(id,perfil,config) VALUES (?,?,?)').run(nuevo,perfil,config);
    return nuevo;
  }
  borrar(perfil: string, id: string) { this.db.prepare('DELETE FROM portadas WHERE perfil=? AND id=?').run(perfil,id); }
  borrarPerfil(perfil: string) { this.db.prepare('DELETE FROM portadas WHERE perfil=?').run(perfil); }
  depurar(existe: (id:string)=>boolean) {
    for (const f of this.db.prepare('SELECT DISTINCT perfil FROM portadas').all() as Fila[]) if (!existe(f.perfil)) this.borrarPerfil(f.perfil);
  }
  /** Muestra sin guardar. Las fotos se recuerdan unos minutos: al ajustar se redibuja muchas veces con las mismas. */
  async previa(perfil: string, p: Portada, corte?: AbortSignal) {
    const origen = this.o.origen(perfil);
    if (!origen) throw Error("Perfil desconocido");
    clearTimeout(this.olvido);
    this.olvido = setTimeout(() => this.fotos.clear(), 5*60000).unref();
    const pedir = origen.imagen ?? descargarImagen;
    const imagen = (url: string) => {
      let foto = this.fotos.get(url);
      if (!foto) {
        if (this.fotos.size >= 90) this.fotos.delete(this.fotos.keys().next().value!);
        foto = pedir(url);
        this.fotos.set(url,foto);
        foto.catch(() => this.fotos.delete(url));
      }
      return foto;
    };
    const ancho = String(Math.min(960,Number(p.opciones.ow ?? 960)));
    return dibujar({ ...p, opciones:{ ...p.opciones, ow:ancho, ofmt:'webp' } }, await seleccion(p,origen), { ...origen, imagen }, corte);
  }
  async imagen(id: string): Promise<Imagen | null> {
    const f = this.db.prepare('SELECT * FROM portadas WHERE id=?').get(id) as Fila | undefined;
    if (!f) return null;
    const anterior = f.datos ? { datos:f.datos, tipo:f.tipo, etag:f.etag } : null;
    if (f.proxima > this.ahora()) return anterior;
    let tarea = this.pendientes.get(id);
    if (!tarea) {
      tarea = Promise.resolve().then(() => this.renovar(f)).catch(() => {
        this.db.prepare('UPDATE portadas SET proxima=? WHERE id=? AND revision=?').run(this.ahora()+60000,id,f.revision);
        return null;
      }).finally(() => this.pendientes.delete(id));
      this.pendientes.set(id,tarea);
    }
    return anterior ?? tarea;
  }
  private async renovar(f: Fila) {
    const origen = this.o.origen(f.perfil);
    if (!origen) { this.borrarPerfil(f.perfil); return null; }
    const p = this.leer(f);
    const items = await seleccion(p,origen);
    const firma = this.o.cifrador.huella(JSON.stringify([p,origen.idioma,items]));
    const proxima = this.ahora() + (this.o.intervalo ?? 30*60000);
    if (firma === f.firma && f.datos) {
      this.db.prepare('UPDATE portadas SET proxima=?,uso=? WHERE id=? AND revision=?').run(proxima,this.ahora(),f.id,f.revision);
      return { datos:f.datos, tipo:f.tipo, etag:f.etag };
    }
    const {datos,tipo} = await dibujar(p,items,origen);
    if (datos.length > this.max) throw Error('Portada demasiado grande');
    const etag = '"' + createHash('sha256').update(datos).digest('base64url') + '"';
    return this.db.transaction(() => {
      if (!this.db.prepare('SELECT 1 FROM portadas WHERE id=? AND revision=?').get(f.id,f.revision)) return null;
      this.recortar(datos.length,f.id);
      this.db.prepare('UPDATE portadas SET datos=?,tipo=?,etag=?,firma=?,proxima=?,uso=? WHERE id=?')
        .run(datos,tipo,etag,firma,proxima,this.ahora(),f.id);
      return { datos,tipo,etag };
    })();
  }
}
