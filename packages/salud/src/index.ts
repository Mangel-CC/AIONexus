import type Database from 'better-sqlite3';
import { abrirBase } from '@aionexus/sqlite';

/**
 * Salud de las fuentes medida con el tráfico real (sin sondeos extra a servicios externos).
 * Se guarda agregado por hora: llamadas, errores y tiempos; más el último error de cada fuente.
 */
const ESQUEMA = `
CREATE TABLE IF NOT EXISTS salud_hora (fuente TEXT NOT NULL, hora INTEGER NOT NULL, n INTEGER NOT NULL, errores INTEGER NOT NULL,
  ms_total INTEGER NOT NULL, ms_max INTEGER NOT NULL, PRIMARY KEY (fuente, hora));
CREATE TABLE IF NOT EXISTS salud_fuente (fuente TEXT PRIMARY KEY, ultimo INTEGER NOT NULL, ultimo_error INTEGER, error_texto TEXT);
`;
const HORA = 3600_000;

export type EstadoFuente = 'en-linea' | 'lento' | 'con-errores' | 'sin-uso';
export interface ResumenFuente {
  fuente: string;
  llamadas: number;
  errores: number;
  /** Promedio de respuesta en ms (últimas 24 h). */
  promedioMs: number | null;
  /** 24 cubetas, de la hora más vieja a la actual: llamadas y errores. */
  porHora: { n: number; errores: number }[];
  ultimo: number | null;
  ultimoError: { t: number; texto: string } | null;
  estado: EstadoFuente;
}

export interface OpcionesSalud { lentoMs?: number; ahora?: () => number }

export class Salud {
  private db: Database.Database;
  private lentoMs: number;
  private ahora: () => number;
  private ins: Database.Statement;
  private upd: Database.Statement;

  constructor(ruta: string, o: OpcionesSalud = {}) {
    this.db = abrirBase(ruta);
    this.db.exec(ESQUEMA);
    this.lentoMs = o.lentoMs ?? 5000;
    this.ahora = o.ahora ?? Date.now;
    this.ins = this.db.prepare(`INSERT INTO salud_hora (fuente,hora,n,errores,ms_total,ms_max) VALUES (?,?,1,?,?,?)
      ON CONFLICT(fuente,hora) DO UPDATE SET n=n+1, errores=errores+excluded.errores, ms_total=ms_total+excluded.ms_total, ms_max=MAX(ms_max,excluded.ms_max)`);
    this.upd = this.db.prepare(`INSERT INTO salud_fuente (fuente,ultimo,ultimo_error,error_texto) VALUES (?,?,?,?)
      ON CONFLICT(fuente) DO UPDATE SET ultimo=excluded.ultimo,
        ultimo_error=COALESCE(excluded.ultimo_error, ultimo_error), error_texto=COALESCE(excluded.error_texto, error_texto)`);
  }

  /** Anota una llamada. Nunca lanza: medir no debe romper el servicio. */
  registrar(fuente: string, ms: number, ok: boolean, error?: string) {
    try {
      const t = this.ahora();
      this.ins.run(fuente, Math.floor(t / HORA), ok ? 0 : 1, Math.max(0, Math.round(ms)), Math.max(0, Math.round(ms)));
      this.upd.run(fuente, t, ok ? null : t, ok ? null : (error ?? 'error').slice(0, 300));
    } catch { /* sin efecto */ }
  }

  /** Mide una promesa: cuenta como error si lanza o si `esError(resultado)` es verdadero. */
  async medir<T>(fuente: string, fn: () => Promise<T>, esError?: (r: T) => string | false): Promise<T> {
    const t0 = this.ahora();
    try {
      const r = await fn();
      const e = esError?.(r);
      this.registrar(fuente, this.ahora() - t0, !e, e || undefined);
      return r;
    } catch (err: any) {
      this.registrar(fuente, this.ahora() - t0, false, String(err?.message ?? err));
      throw err;
    }
  }

  resumen(): ResumenFuente[] {
    const actual = Math.floor(this.ahora() / HORA);
    const filas = this.db.prepare('SELECT * FROM salud_hora WHERE hora > ?').all(actual - 24) as any[];
    const fuentes = this.db.prepare('SELECT * FROM salud_fuente ORDER BY fuente').all() as any[];
    return fuentes.map((f) => {
      const mias = filas.filter((r) => r.fuente === f.fuente);
      const porHora = Array.from({ length: 24 }, (_, i) => {
        const r = mias.find((x) => x.hora === actual - 23 + i);
        return { n: r?.n ?? 0, errores: r?.errores ?? 0 };
      });
      const llamadas = mias.reduce((a, r) => a + r.n, 0);
      const errores = mias.reduce((a, r) => a + r.errores, 0);
      const promedioMs = llamadas ? Math.round(mias.reduce((a, r) => a + r.ms_total, 0) / llamadas) : null;
      // Estado según la última hora con tráfico (reciente pesa más que el día completo).
      const reciente = mias.filter((r) => r.hora >= actual - 1);
      const rn = reciente.reduce((a, r) => a + r.n, 0), re = reciente.reduce((a, r) => a + r.errores, 0);
      const rms = rn ? reciente.reduce((a, r) => a + r.ms_total, 0) / rn : 0;
      const estado: EstadoFuente = !llamadas ? 'sin-uso'
        : rn && re / rn >= 0.5 ? 'con-errores'
        : rn && rms > this.lentoMs ? 'lento' : 'en-linea';
      return {
        fuente: f.fuente, llamadas, errores, promedioMs, porHora, ultimo: f.ultimo ?? null,
        ultimoError: f.ultimo_error ? { t: f.ultimo_error, texto: f.error_texto } : null, estado,
      };
    });
  }

  /** Borra horas de más de `dias` días (llamar de vez en cuando). */
  podar(dias = 7) {
    this.db.prepare('DELETE FROM salud_hora WHERE hora < ?').run(Math.floor(this.ahora() / HORA) - dias * 24);
  }
}
