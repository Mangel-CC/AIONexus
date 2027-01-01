import type Database from 'better-sqlite3';
import { abrirBase } from '@aionexus/sqlite';

/** Bitácora: qué pasó, quién y cuándo. Sin datos sensibles (nada de llaves ni URLs de debrid). */
export type TipoEvento = 'reproduccion' | 'cambio' | 'error' | 'sistema';
export interface Evento { id: number; t: number; tipo: TipoEvento; perfilId: string | null; quien: string; que: string; detalle: string | null }
export interface NuevoEvento { tipo: TipoEvento; quien: string; que: string; perfilId?: string | null; detalle?: string | null }

const ESQUEMA = `
CREATE TABLE IF NOT EXISTS evento (id INTEGER PRIMARY KEY AUTOINCREMENT, t INTEGER NOT NULL, tipo TEXT NOT NULL,
  perfil_id TEXT, quien TEXT NOT NULL, que TEXT NOT NULL, detalle TEXT);
CREATE INDEX IF NOT EXISTS evento_t ON evento (t DESC);
CREATE INDEX IF NOT EXISTS evento_tipo_t ON evento (tipo, t DESC);
`;

export class Registro {
  private db: Database.Database;
  private ins: Database.Statement;
  constructor(ruta: string, private ahora: () => number = Date.now) {
    this.db = abrirBase(ruta);
    this.db.exec(ESQUEMA);
    this.ins = this.db.prepare('INSERT INTO evento (t,tipo,perfil_id,quien,que,detalle) VALUES (?,?,?,?,?,?)');
  }

  /**
   * Anota un evento. Nunca lanza. `unicoMs`: si el mismo evento (tipo+perfil+qué) ya se anotó
   * en esa ventana, no se repite (p. ej. el reproductor pide el mismo video varias veces).
   */
  anotar(e: NuevoEvento, unicoMs = 0) {
    try {
      const t = this.ahora();
      if (unicoMs > 0) {
        const r = this.db.prepare('SELECT 1 FROM evento WHERE tipo=? AND IFNULL(perfil_id,\'\')=? AND que=? AND t>? LIMIT 1')
          .get(e.tipo, e.perfilId ?? '', e.que.slice(0, 300), t - unicoMs);
        if (r) return;
      }
      this.ins.run(t, e.tipo, e.perfilId ?? null, e.quien.slice(0, 80), e.que.slice(0, 300), e.detalle?.slice(0, 500) ?? null);
    } catch { /* anotar nunca rompe el servicio */ }
  }

  /** Eventos del más nuevo al más viejo. `antesDe` (id) para paginar. */
  /** `perfilIds`: solo eventos de esos perfiles (lo que ve una cuenta que no es de administrador). */
  listar(o: { tipo?: TipoEvento; perfilId?: string; perfilIds?: string[]; antesDe?: number; limite?: number } = {}): Evento[] {
    const w: string[] = [], a: unknown[] = [];
    if (o.tipo) { w.push('tipo=?'); a.push(o.tipo); }
    if (o.perfilId) { w.push('perfil_id=?'); a.push(o.perfilId); }
    if (o.perfilIds) { w.push(`perfil_id IN (${o.perfilIds.map(() => '?').join(',') || 'NULL'})`); a.push(...o.perfilIds); }
    if (o.antesDe) { w.push('id<?'); a.push(o.antesDe); }
    const sql = `SELECT * FROM evento ${w.length ? 'WHERE ' + w.join(' AND ') : ''} ORDER BY id DESC LIMIT ?`;
    return (this.db.prepare(sql).all(...a, Math.min(o.limite ?? 100, 500)) as any[])
      .map((r) => ({ id: r.id, t: r.t, tipo: r.tipo, perfilId: r.perfil_id, quien: r.quien, que: r.que, detalle: r.detalle }));
  }

  /** Último evento de reproducción de cada perfil (para «Ahora» en Perfiles). */
  ultimaReproduccion(): Map<string, Evento> {
    const filas = this.db.prepare(`SELECT e.* FROM evento e JOIN (SELECT perfil_id, MAX(id) id FROM evento WHERE tipo='reproduccion' AND perfil_id IS NOT NULL GROUP BY perfil_id) u ON u.id=e.id`).all() as any[];
    return new Map(filas.map((r) => [r.perfil_id, { id: r.id, t: r.t, tipo: r.tipo, perfilId: r.perfil_id, quien: r.quien, que: r.que, detalle: r.detalle }]));
  }

  /** Reproducciones por perfil desde `desde` (ms). */
  conteoReproducciones(desde: number): Map<string, number> {
    const filas = this.db.prepare(`SELECT perfil_id, COUNT(*) n FROM evento WHERE tipo='reproduccion' AND t>=? AND perfil_id IS NOT NULL GROUP BY perfil_id`).all(desde) as any[];
    return new Map(filas.map((r) => [r.perfil_id, r.n]));
  }

  podar(dias = 90) { this.db.prepare('DELETE FROM evento WHERE t < ?').run(this.ahora() - dias * 86400e3); }
}
