/**
 * Sesiones guardadas en el servidor, como las de AIOStreams (config_sessions):
 * - el navegador solo guarda un token aleatorio; aquí se guarda su hash (copiar la base no sirve para entrar);
 * - sin «Mantener la sesión»: 1 día; con ella: 30 días que se renuevan al usarla, con tope fijo de 90 desde que se abrió
 *   (una cookie copiada muere en una fecha conocida);
 * - se invalidan al cambiar la contraseña (se guarda la huella de la contraseña con que se abrieron);
 * - se pueden cerrar una por una o todas.
 * `cuenta` identifica a quién pertenece (hoy el administrador; después, cada cuenta).
 */
import type Database from 'better-sqlite3';
import { abrirBase } from '@aionexus/sqlite';
import { createHash, randomBytes } from 'node:crypto';

export interface OpcionesSesiones { corta?: number; deslizante?: number; tope?: number; ahora?: () => number }
export interface Sesion { id: string; cuenta: string; recordada: boolean; creada: number; usada: number; vence: number; dispositivo: string }

const DIA = 86400e3;
const hash = (t: string) => createHash('sha256').update(t).digest('base64url');

export class Sesiones {
  private db: Database.Database;
  private corta: number; private deslizante: number; private tope: number; private ahora: () => number;
  constructor(ruta: string, o: OpcionesSesiones = {}) {
    this.corta = o.corta ?? DIA; this.deslizante = o.deslizante ?? 30 * DIA; this.tope = o.tope ?? 90 * DIA; this.ahora = o.ahora ?? Date.now;
    this.db = abrirBase(ruta);
    this.db.exec(`CREATE TABLE IF NOT EXISTS sesion (id TEXT PRIMARY KEY, cuenta TEXT NOT NULL, huella_clave TEXT NOT NULL, recordada INTEGER NOT NULL,
      creada INTEGER NOT NULL, usada INTEGER NOT NULL, vence INTEGER NOT NULL, dispositivo TEXT NOT NULL DEFAULT '');
      CREATE INDEX IF NOT EXISTS sesion_cuenta ON sesion(cuenta); CREATE INDEX IF NOT EXISTS sesion_vence ON sesion(vence);`);
  }

  /** Abre una sesión (la contraseña ya se verificó). Devuelve el token para la cookie. */
  abrir(cuenta: string, huellaClave: string, recordar: boolean, dispositivo = ''): { token: string; vence: number; recordada: boolean } {
    const token = randomBytes(32).toString('base64url');
    const t = this.ahora();
    const vence = recordar ? Math.min(t + this.deslizante, t + this.tope) : t + this.corta;
    this.db.prepare('INSERT INTO sesion (id,cuenta,huella_clave,recordada,creada,usada,vence,dispositivo) VALUES (?,?,?,?,?,?,?,?)')
      .run(hash(token), cuenta, huellaClave, recordar ? 1 : 0, t, t, vence, dispositivo.slice(0, 120));
    this.limpiar();
    return { token, vence, recordada: recordar };
  }

  /** Valida el token; si es recordada, la renueva (sin pasar el tope). null si no existe, venció o cambió la contraseña. */
  /** `huella` puede depender de la cuenta (p. ej. el sello de su contraseña). */
  validar(token: string, huella: string | ((cuenta: string) => string)): Sesion | null {
    if (!token) return null;
    const id = hash(token);
    const f = this.db.prepare('SELECT * FROM sesion WHERE id = ?').get(id) as any;
    if (!f) return null;
    const t = this.ahora();
    const huellaClaveActual = typeof huella === 'function' ? huella(f.cuenta) : huella;
    if (f.vence <= t || !huellaClaveActual || f.huella_clave !== huellaClaveActual) { this.db.prepare('DELETE FROM sesion WHERE id = ?').run(id); return null; }
    let vence = f.vence;
    // Renovar como mucho una vez por minuto (no escribir en cada petición).
    if (f.recordada && t - f.usada > 60e3) {
      vence = Math.min(t + this.deslizante, f.creada + this.tope);
      this.db.prepare('UPDATE sesion SET usada = ?, vence = ? WHERE id = ?').run(t, vence, id);
    }
    return { id, cuenta: f.cuenta, recordada: !!f.recordada, creada: f.creada, usada: t, vence, dispositivo: f.dispositivo };
  }

  cerrar(token: string) { this.db.prepare('DELETE FROM sesion WHERE id = ?').run(hash(token)); }
  cerrarPorId(id: string, cuenta: string) { return this.db.prepare('DELETE FROM sesion WHERE id = ? AND cuenta = ?').run(id, cuenta).changes > 0; }
  /** Cierra todas las de la cuenta menos (opcional) la actual. */
  cerrarTodas(cuenta: string, salvoToken?: string): number {
    return this.db.prepare('DELETE FROM sesion WHERE cuenta = ? AND id != ?').run(cuenta, salvoToken ? hash(salvoToken) : '').changes;
  }
  listar(cuenta: string): Sesion[] {
    this.limpiar();
    return (this.db.prepare('SELECT * FROM sesion WHERE cuenta = ? ORDER BY usada DESC').all(cuenta) as any[])
      .map((f) => ({ id: f.id, cuenta: f.cuenta, recordada: !!f.recordada, creada: f.creada, usada: f.usada, vence: f.vence, dispositivo: f.dispositivo }));
  }
  private limpiar() { this.db.prepare('DELETE FROM sesion WHERE vence <= ?').run(this.ahora()); }
  cerrarBase() { this.db.close(); }
}

/** Nombre corto del dispositivo a partir del agente del navegador («Chrome en Android»). */
export function dispositivoDe(ua: string): string {
  const nav = /Edg\//.test(ua) ? 'Edge' : /OPR\//.test(ua) ? 'Opera' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : 'Navegador';
  const so = /Android/.test(ua) ? 'Android' : /iPhone|iPad/.test(ua) ? 'iPhone' : /Windows/.test(ua) ? 'Windows' : /Mac OS X/.test(ua) ? 'Mac' : /Linux/.test(ua) ? 'Linux' : '';
  return so ? `${nav} en ${so}` : nav;
}
