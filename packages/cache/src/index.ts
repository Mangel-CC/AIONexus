import type Database from 'better-sqlite3';
import { abrirBase } from '@aionexus/sqlite';

/**
 * Caché clave → valor JSON en SQLite, con vida máxima y tope de entradas. Sobrevive reinicios.
 * Lecturas síncronas (better-sqlite3); las escrituras también, son pocas y pequeñas.
 */
export interface OpcionesCache { /** Vida máxima en ms. */ vida: number; /** Tope de entradas (se borran las más viejas). */ maximo?: number; ahora?: () => number;
  /** Guarda los valores cifrados. Lo escrito antes sin cifrar se sigue leyendo. */ cifrador?: { cifrar(v: string): Buffer; descifrar(d: Buffer): string } }

export class CacheDisco<T = unknown> {
  private db: Database.Database;
  private ahora: () => number;
  private escrituras = 0;
  constructor(ruta: string, private readonly o: OpcionesCache) {
    this.db = abrirBase(ruta);
    this.db.exec('CREATE TABLE IF NOT EXISTS cache (clave TEXT PRIMARY KEY, t INTEGER NOT NULL, valor TEXT NOT NULL)');
    this.ahora = o.ahora ?? Date.now;
    this.limpiar();
  }
  private poner(v: unknown): string | Buffer { const t = JSON.stringify(v); return this.o.cifrador ? this.o.cifrador.cifrar(t) : t; }
  private leer(v: string | Buffer): any { return JSON.parse(typeof v === 'string' ? v : this.o.cifrador!.descifrar(v)); }
  /** Valor y su antigüedad, o undefined si no está o ya venció. */
  obtener(clave: string): { valor: T; t: number } | undefined {
    const f = this.db.prepare('SELECT t, valor FROM cache WHERE clave=?').get(clave) as { t: number; valor: string | Buffer } | undefined;
    if (!f || this.ahora() - f.t >= this.o.vida) return undefined;
    try { return { valor: this.leer(f.valor) as T, t: f.t }; } catch { return undefined; }
  }
  /** Momento en que se guardó (aunque haya vencido), o undefined. */
  momento(clave: string): number | undefined {
    return (this.db.prepare('SELECT t FROM cache WHERE clave=?').get(clave) as { t: number } | undefined)?.t;
  }
  guardar(clave: string, valor: T): void {
    this.db.prepare('INSERT OR REPLACE INTO cache (clave, t, valor) VALUES (?,?,?)').run(clave, this.ahora(), this.poner(valor));
    if (++this.escrituras % 50 === 0) this.limpiar();
  }
  /** Recorre lo guardado y deja en cada entrada solo los elementos que sirven; las que cambian quedan como viejas para que se renueven. */
  depurar(sirve: (x: any) => boolean, envejecerMs = 0, deClave: (clave: string) => boolean = () => true): number {
    let n = 0;
    this.db.transaction(() => {
      for (const { clave } of this.db.prepare('SELECT clave FROM cache').all() as { clave: string }[]) {
        if (!deClave(clave)) continue;
        const f = this.db.prepare('SELECT t, valor FROM cache WHERE clave=?').get(clave) as { t: number; valor: string | Buffer };
        let v: any; try { v = this.leer(f.valor); } catch { continue; }
        if (!Array.isArray(v)) continue;
        const q = v.filter(sirve);
        if (q.length === v.length) continue;
        n++;
        if (q.length) this.db.prepare('UPDATE cache SET valor=?, t=? WHERE clave=?').run(this.poner(q), Math.min(f.t, this.ahora() - envejecerMs), clave);
        else this.borrar(clave);
      }
    })();
    return n;
  }
  borrar(clave: string): void { this.db.prepare('DELETE FROM cache WHERE clave=?').run(clave); }
  /** Quita lo vencido y lo que pase del tope. */
  limpiar(): void {
    this.db.prepare('DELETE FROM cache WHERE t < ?').run(this.ahora() - this.o.vida);
    if (this.o.maximo) this.db.prepare('DELETE FROM cache WHERE clave IN (SELECT clave FROM cache ORDER BY t DESC LIMIT -1 OFFSET ?)').run(this.o.maximo);
  }
  get tamano(): number { return (this.db.prepare('SELECT COUNT(*) n FROM cache').get() as { n: number }).n; }
  cerrar(): void { this.db.close(); }
}
