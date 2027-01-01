/**
 * Cuentas de AIONexus: usuario + contraseña (sin UUID). Cada cuenta tiene sus perfiles; la de administrador
 * ve y administra todo. El registro está cerrado: las cuentas las crea el administrador o se abren con una
 * invitación de un solo uso (7 días).
 * - Contraseñas con scrypt y sal propia; nunca se guardan ni se devuelven.
 * - `sello`: cambia al cambiar la contraseña; las sesiones lo usan como huella (se cierran solas).
 */
import type Database from 'better-sqlite3';
import { abrirBase } from '@aionexus/sqlite';
import { createHash, randomBytes, randomUUID, scryptSync, timingSafeEqual } from 'node:crypto';

export type Rol = 'admin' | 'usuario';
export interface Cuenta { id: string; usuario: string; nombre: string; rol: Rol; creada: number; ultimaEntrada: number | null }

const ESQUEMA = `
CREATE TABLE IF NOT EXISTS cuenta (id TEXT PRIMARY KEY, usuario TEXT NOT NULL UNIQUE, nombre TEXT NOT NULL, rol TEXT NOT NULL,
  clave TEXT NOT NULL, sello TEXT NOT NULL, creada INTEGER NOT NULL, ultima_entrada INTEGER);
CREATE TABLE IF NOT EXISTS invitacion (id TEXT PRIMARY KEY, nombre TEXT NOT NULL, rol TEXT NOT NULL, creada INTEGER NOT NULL,
  vence INTEGER NOT NULL, creada_por TEXT NOT NULL);
`;
const N = 16384;
const hashClave = (clave: string) => {
  const sal = randomBytes(16);
  return `scrypt$${N}$${sal.toString('base64url')}$${scryptSync(clave.normalize('NFKC'), sal, 32, { N }).toString('base64url')}`;
};
const coincide = (clave: string, guardada: string) => {
  const [alg, n, sal, h] = guardada.split('$');
  if (alg !== 'scrypt') return false;
  const a = scryptSync(clave.normalize('NFKC'), Buffer.from(sal, 'base64url'), 32, { N: Number(n) }), b = Buffer.from(h, 'base64url');
  return a.length === b.length && timingSafeEqual(a, b);
};
const hashToken = (t: string) => createHash('sha256').update(t).digest('base64url');
/** Usuario: minúsculas, letras, números, punto, guion y guion bajo; 3 a 32. */
export const normalizarUsuario = (u: string) => u.trim().toLowerCase();
export const usuarioValido = (u: string) => /^[a-z0-9._-]{3,32}$/.test(u);
export const claveValida = (c: string) => c.length >= 8 && c.length <= 200;

export class Cuentas {
  private db: Database.Database;
  /** Hash falso para que entrar con un usuario que no existe tarde lo mismo. */
  private falso = hashClave(randomBytes(12).toString('hex'));
  constructor(ruta: string) {
    this.db = abrirBase(ruta);
    this.db.exec(ESQUEMA);
  }
  private fila = (r: any): Cuenta => ({ id: r.id, usuario: r.usuario, nombre: r.nombre, rol: r.rol, creada: r.creada, ultimaEntrada: r.ultima_entrada ?? null });

  hay(): boolean { return !!this.db.prepare('SELECT 1 FROM cuenta LIMIT 1').get(); }
  crear(usuario: string, nombre: string, clave: string, rol: Rol = 'usuario'): Cuenta {
    const u = normalizarUsuario(usuario);
    if (!usuarioValido(u)) throw new Error('El usuario debe tener de 3 a 32 letras, números, punto o guion, sin espacios.');
    if (!claveValida(clave)) throw new Error('La contraseña debe tener al menos 8 caracteres.');
    if (this.db.prepare('SELECT 1 FROM cuenta WHERE usuario = ?').get(u)) throw new Error('Ese usuario ya existe.');
    const id = randomUUID();
    this.db.prepare('INSERT INTO cuenta (id,usuario,nombre,rol,clave,sello,creada) VALUES (?,?,?,?,?,?,?)')
      .run(id, u, nombre.trim().slice(0, 40) || u, rol, hashClave(clave), randomBytes(16).toString('base64url'), Date.now());
    return this.obtener(id)!;
  }
  obtener(id: string): Cuenta | null { const r = this.db.prepare('SELECT * FROM cuenta WHERE id = ?').get(id); return r ? this.fila(r) : null; }
  porUsuario(usuario: string): Cuenta | null { const r = this.db.prepare('SELECT * FROM cuenta WHERE usuario = ?').get(normalizarUsuario(usuario)); return r ? this.fila(r) : null; }
  listar(): Cuenta[] { return (this.db.prepare('SELECT * FROM cuenta ORDER BY rol, creada').all() as any[]).map(this.fila); }
  /** Verifica usuario y contraseña; devuelve la cuenta o null (mismo tiempo si el usuario no existe). */
  entrar(usuario: string, clave: string): Cuenta | null {
    const r = this.db.prepare('SELECT * FROM cuenta WHERE usuario = ?').get(normalizarUsuario(usuario)) as any;
    const ok = coincide(clave, r?.clave ?? this.falso);
    if (!r || !ok) return null;
    this.db.prepare('UPDATE cuenta SET ultima_entrada = ? WHERE id = ?').run(Date.now(), r.id);
    return this.fila(r);
  }
  /** Anota la última entrada (al abrir sesión por cualquier vía). */
  tocar(id: string) { this.db.prepare('UPDATE cuenta SET ultima_entrada = ? WHERE id = ?').run(Date.now(), id); }
  /** Huella para las sesiones: cambia con la contraseña. */
  sello(id: string): string { return (this.db.prepare('SELECT sello FROM cuenta WHERE id = ?').get(id) as any)?.sello ?? ''; }
  cambiarClave(id: string, nueva: string) {
    if (!claveValida(nueva)) throw new Error('La contraseña debe tener al menos 8 caracteres.');
    this.db.prepare('UPDATE cuenta SET clave = ?, sello = ? WHERE id = ?').run(hashClave(nueva), randomBytes(16).toString('base64url'), id);
  }
  comprobar(id: string, clave: string): boolean { const r = this.db.prepare('SELECT clave FROM cuenta WHERE id = ?').get(id) as any; return !!r && coincide(clave, r.clave); }
  renombrar(id: string, nombre: string) { this.db.prepare('UPDATE cuenta SET nombre = ? WHERE id = ?').run(nombre.trim().slice(0, 40), id); }
  borrar(id: string): boolean {
    const c = this.obtener(id);
    if (!c || (c.rol === 'admin' && this.listar().filter((x) => x.rol === 'admin').length <= 1)) return false; // nunca la última de administrador
    return this.db.prepare('DELETE FROM cuenta WHERE id = ?').run(id).changes > 0;
  }

  /** Invitación de un solo uso: devuelve el token para el enlace. */
  invitar(nombre: string, creadaPor: string, rol: Rol = 'usuario', dias = 7): { token: string; vence: number } {
    const token = randomBytes(24).toString('base64url'), t = Date.now(), vence = t + dias * 86400e3;
    this.db.prepare('INSERT INTO invitacion (id,nombre,rol,creada,vence,creada_por) VALUES (?,?,?,?,?,?)').run(hashToken(token), nombre.trim().slice(0, 40), rol, t, vence, creadaPor);
    return { token, vence };
  }
  invitacion(token: string): { nombre: string; rol: Rol; vence: number } | null {
    this.db.prepare('DELETE FROM invitacion WHERE vence <= ?').run(Date.now());
    const r = this.db.prepare('SELECT * FROM invitacion WHERE id = ?').get(hashToken(token)) as any;
    return r ? { nombre: r.nombre, rol: r.rol, vence: r.vence } : null;
  }
  invitaciones(): { id: string; nombre: string; vence: number }[] {
    this.db.prepare('DELETE FROM invitacion WHERE vence <= ?').run(Date.now());
    return (this.db.prepare('SELECT id, nombre, vence FROM invitacion ORDER BY creada DESC').all() as any[]);
  }
  anularInvitacion(id: string) { this.db.prepare('DELETE FROM invitacion WHERE id = ?').run(id); }
  /** Usa la invitación (se borra) y crea la cuenta. */
  aceptar(token: string, usuario: string, clave: string, nombre?: string): Cuenta {
    const inv = this.invitacion(token);
    if (!inv) throw new Error('La invitación ya se usó o venció.');
    const c = this.crear(usuario, nombre?.trim() || inv.nombre, clave, inv.rol);
    this.db.prepare('DELETE FROM invitacion WHERE id = ?').run(hashToken(token));
    return c;
  }
  cerrarBase() { this.db.close(); }
}
