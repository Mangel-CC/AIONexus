import type Database from 'better-sqlite3';
import { abrirBase } from '@aionexus/sqlite';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { Cifrador } from '@aionexus/cifrado';
import { Preferencias, VALORES_ANTERIORES, aplicarCambiosCatalogos, type CatPerfil, type Credenciales, type Perfil, type PerfilEfectivo } from '@aionexus/modelo';

const ESQUEMA = `
CREATE TABLE IF NOT EXISTS perfil (id TEXT PRIMARY KEY, nombre TEXT NOT NULL, padre_id TEXT REFERENCES perfil(id),
  preferencias TEXT NOT NULL DEFAULT '{}', creado INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS credencial (proveedor TEXT NOT NULL, perfil_id TEXT, dato BLOB NOT NULL,
  PRIMARY KEY (proveedor, perfil_id));
CREATE TABLE IF NOT EXISTS enlace (token_hash TEXT PRIMARY KEY, perfil_id TEXT NOT NULL REFERENCES perfil(id),
  cliente TEXT, creado INTEGER NOT NULL, revocado INTEGER, ultimo_uso INTEGER);
`;

/** Almacén de perfiles, credenciales cifradas y enlaces revocables. */
export class Perfiles {
  private db: Database.Database;
  private cifrador: Cifrador;

  constructor(ruta: string, secretKey: string) {
    this.db = abrirBase(ruta);
    this.db.exec(ESQUEMA);
    const cols = (this.db.prepare('PRAGMA table_info(enlace)').all() as { name: string }[]).map((c) => c.name);
    if (!cols.includes('token_cifrado')) this.db.exec('ALTER TABLE enlace ADD COLUMN token_cifrado BLOB');
    // Cuentas (2026-12-26): cada perfil pertenece a una cuenta; NULL = sin asignar (se asigna al crear la primera).
    const colsP = (this.db.prepare('PRAGMA table_info(perfil)').all() as { name: string }[]).map((c) => c.name);
    if (!colsP.includes('cuenta_id')) this.db.exec('ALTER TABLE perfil ADD COLUMN cuenta_id TEXT');
    // Perfil de Nuvio vinculado (profile_index). Columna aparte: NO se hereda como las preferencias.
    if (!colsP.includes('nuvio_perfil')) this.db.exec('ALTER TABLE perfil ADD COLUMN nuvio_perfil INTEGER');
    this.cifrador = new Cifrador(secretKey, 'aionexus/credenciales');
    this.fijarValoresAnteriores();
  }
  /** Una sola vez: los perfiles base creados antes de vaciar los valores de fábrica los guardan de forma explícita. */
  private fijarValoresAnteriores() {
    const version = this.db.pragma('user_version', { simple: true }) as number;
    if (version >= 2) return;
    const catalogos = [{ type: 'movie', id: 'tmdb.trending', name: 'Tendencias' }, { type: 'series', id: 'tmdb.trending', name: 'Tendencias' }];
    this.db.transaction(() => {
      for (const r of this.db.prepare('SELECT id, preferencias FROM perfil WHERE padre_id IS NULL').all() as { id: string; preferencias: string }[])
        this.db.prepare('UPDATE perfil SET preferencias=? WHERE id=?').run(JSON.stringify({ ...(version < 1 ? VALORES_ANTERIORES : {}), catalogos, ...JSON.parse(r.preferencias) }), r.id);
      this.db.pragma('user_version = 2');
    })();
  }

  /** Crea un perfil. Sin `cuentaId` hereda la cuenta del perfil base (si lo hay). */
  crear(nombre: string, preferencias: Partial<Preferencias> = {}, padreId: string | null = null, cuentaId: string | null = null): Perfil {
    const id = randomUUID();
    const cuenta = cuentaId ?? (padreId ? this.cuentaDe(padreId) : null);
    this.db.prepare('INSERT INTO perfil (id,nombre,padre_id,preferencias,creado,cuenta_id) VALUES (?,?,?,?,?,?)')
      .run(id, nombre, padreId, JSON.stringify(preferencias), Date.now(), cuenta);
    return { id, nombre, padreId, preferencias };
  }

  obtener(id: string): Perfil | null {
    const r = this.db.prepare('SELECT * FROM perfil WHERE id=?').get(id) as any;
    return r ? { id: r.id, nombre: r.nombre, padreId: r.padre_id, preferencias: JSON.parse(r.preferencias) } : null;
  }

  /** Perfil con preferencias efectivas: valores por defecto ← ancestros ← propias. */
  efectivo(id: string): PerfilEfectivo | null {
    const cadena: Perfil[] = [];
    for (let p = this.obtener(id); p && cadena.length < 10; p = p.padreId ? this.obtener(p.padreId) : null) cadena.unshift(p);
    if (!cadena.length) return null;
    const mezcla: Record<string, any> = Object.assign({}, ...cadena.map((p) => p.preferencias));
    // Catálogos: una lista completa reemplaza; los cambios se aplican sobre lo heredado hasta ahí.
    let cats = Preferencias.shape.catalogos.parse(undefined) as CatPerfil[];
    for (const p of cadena) {
      if (Array.isArray(p.preferencias.catalogos)) cats = p.preferencias.catalogos;
      else if (p.preferencias.catalogosCambios) cats = aplicarCambiosCatalogos(cats, p.preferencias.catalogosCambios);
    }
    mezcla.catalogos = cats; delete mezcla.catalogosCambios;
    mezcla.fichas = Object.assign({}, ...cadena.map((p) => p.preferencias.fichas ?? {}));
    return { ...cadena[cadena.length - 1], efectivas: Preferencias.parse(mezcla) };
  }

  private cifrar(valor: string): Buffer { return this.cifrador.cifrar(valor); }
  private descifrar(dato: Buffer): string { return this.cifrador.descifrar(dato); }

  /** Guarda una credencial cifrada. perfilId null = de toda la instalación. */
  guardarCredencial(proveedor: string, valor: string, perfilId: string | null = null) {
    const dato = this.cifrar(valor);
    this.db.prepare('INSERT OR REPLACE INTO credencial (proveedor,perfil_id,dato) VALUES (?,?,?)').run(proveedor, perfilId ?? '', dato);
  }

  /** Credenciales del perfil; las del perfil pisan a las de la instalación. */
  credenciales(perfilId: string): Credenciales {
    // Orden: instalación ('') ← cuenta ('cuenta:<id>') ← perfil. Las de la cuenta pisan a las generales.
    const cuenta = this.cuentaDe(perfilId);
    const ambitos = ['', ...(cuenta ? [`cuenta:${cuenta}`] : []), perfilId];
    const filas = this.db.prepare(`SELECT proveedor, perfil_id, dato FROM credencial WHERE perfil_id IN (${ambitos.map(() => '?').join(',')})`)
      .all(...ambitos) as { proveedor: string; perfil_id: string; dato: Buffer }[];
    filas.sort((a, b) => ambitos.indexOf(a.perfil_id) - ambitos.indexOf(b.perfil_id));
    const out: Record<string, string> = {};
    // La sesión de Nuvio es de la cuenta, no una llave de los perfiles.
    for (const f of filas) if (f.proveedor !== 'nuvio-sesion') out[f.proveedor] = this.descifrar(f.dato);
    return out as Credenciales;
  }

  /** Perfil de Nuvio vinculado (profile_index) o null. */
  nuvioDe(perfilId: string): number | null {
    return (this.db.prepare('SELECT nuvio_perfil FROM perfil WHERE id=?').get(perfilId) as any)?.nuvio_perfil ?? null;
  }
  /** Vincula (o desvincula con null) un perfil con uno de Nuvio; dentro de una cuenta, cada perfil de Nuvio una sola vez. */
  vincularNuvio(perfilId: string, indice: number | null) {
    this.db.transaction(() => {
      const cuenta = this.cuentaDe(perfilId);
      if (indice != null) this.db.prepare('UPDATE perfil SET nuvio_perfil=NULL WHERE nuvio_perfil=? AND cuenta_id IS ? AND id<>?').run(indice, cuenta, perfilId);
      this.db.prepare('UPDATE perfil SET nuvio_perfil=? WHERE id=?').run(indice, perfilId);
    })();
  }
  /** Una credencial de un ámbito exacto ('' = generales, 'cuenta:<id>', o un perfil), sin mezclar. */
  credencialDe(proveedor: string, ambito: string): string | null {
    const r = this.db.prepare('SELECT dato FROM credencial WHERE proveedor=? AND perfil_id=?').get(proveedor, ambito) as { dato: Buffer } | undefined;
    return r ? this.descifrar(r.dato) : null;
  }

  /** Una credencial en todos los ámbitos donde existe (sin mezclar). */
  credencialEnAmbitos(proveedor: string): { ambito: string; valor: string }[] {
    return (this.db.prepare('SELECT perfil_id, dato FROM credencial WHERE proveedor=?').all(proveedor) as { perfil_id: string; dato: Buffer }[]).map((r) => ({ ambito: r.perfil_id, valor: this.descifrar(r.dato) }));
  }

  /** Cuenta dueña de un perfil (null = sin asignar). */
  cuentaDe(perfilId: string): string | null {
    return (this.db.prepare('SELECT cuenta_id FROM perfil WHERE id=?').get(perfilId) as any)?.cuenta_id ?? null;
  }
  /** Pasa un perfil (y los que dependen de él) a otra cuenta. */
  asignarCuenta(perfilId: string, cuentaId: string) {
    for (const id of [perfilId, ...this.descendientes(perfilId)]) this.db.prepare('UPDATE perfil SET cuenta_id=? WHERE id=?').run(cuentaId, id);
  }
  /** Asigna a una cuenta todos los perfiles sin dueño (al crear la primera cuenta). Devuelve cuántos. */
  asignarSinCuenta(cuentaId: string): number {
    return this.db.prepare('UPDATE perfil SET cuenta_id=? WHERE cuenta_id IS NULL').run(cuentaId).changes;
  }
  /** Llaves de una cuenta: proveedor y sus últimos 4 caracteres. */
  credencialesCuenta(cuentaId: string): { proveedor: string; final: string }[] {
    const filas = this.db.prepare("SELECT proveedor, dato FROM credencial WHERE perfil_id=? AND proveedor<>'nuvio-sesion' ORDER BY proveedor").all(`cuenta:${cuentaId}`) as { proveedor: string; dato: Buffer }[];
    return filas.map((f) => ({ proveedor: f.proveedor, final: this.descifrar(f.dato).slice(-4) }));
  }

  /**
   * Crea un enlace de addon. Se busca por su hash; además se guarda cifrado
   * para que el panel pueda volver a mostrarlo y copiarlo.
   */
  crearEnlace(perfilId: string, cliente = 'nuvio'): string {
    const token = randomBytes(24).toString('base64url');
    this.db.prepare('INSERT INTO enlace (token_hash,perfil_id,cliente,creado,token_cifrado) VALUES (?,?,?,?,?)')
      .run(hash(token), perfilId, cliente, Date.now(), this.cifrar(token));
    return token;
  }

  /** Guarda cifrado el token de un enlace creado antes de existir esa columna (si coincide su hash). */
  recordarEnlace(token: string): boolean {
    return this.db.prepare('UPDATE enlace SET token_cifrado=? WHERE token_hash=? AND token_cifrado IS NULL')
      .run(this.cifrar(token), hash(token)).changes > 0;
  }

  revocarEnlace(token: string) {
    this.revocarPorId(hash(token));
  }

  /** Revoca por el id público del enlace (su hash), sin necesitar el token. */
  revocarPorId(id: string, perfilId?: string): boolean {
    const sql = 'UPDATE enlace SET revocado=? WHERE token_hash=? AND revocado IS NULL' + (perfilId ? ' AND perfil_id=?' : '');
    return this.db.prepare(sql).run(Date.now(), id, ...(perfilId ? [perfilId] : [])).changes > 0;
  }

  /** Enlaces activos de un perfil, del más nuevo al más viejo. `token` es null si no se guardó cifrado. */
  enlaces(perfilId: string): Enlace[] {
    return (this.db.prepare('SELECT * FROM enlace WHERE perfil_id=? AND revocado IS NULL ORDER BY creado DESC').all(perfilId) as any[])
      .map((r) => ({ id: r.token_hash, cliente: r.cliente, creado: r.creado, ultimoUso: r.ultimo_uso ?? null, token: r.token_cifrado ? this.descifrar(r.token_cifrado) : null }));
  }

  /** Último uso de cualquier enlace del perfil (ms) o null. */
  ultimoUso(perfilId: string): number | null {
    return (this.db.prepare('SELECT MAX(ultimo_uso) u FROM enlace WHERE perfil_id=?').get(perfilId) as any)?.u ?? null;
  }

  /** Cambia nombre y/o mezcla preferencias propias (null en un campo = volver a heredarlo). */
  /**
   * Cambia nombre, preferencias (null quita el campo y vuelve a heredarlo) y/o perfil base.
   * `padreId` null = sin base; undefined = no cambia. No permite ciclos.
   */
  actualizar(id: string, cambios: { nombre?: string; preferencias?: Record<string, unknown>; padreId?: string | null }): Perfil | null {
    const p = this.obtener(id);
    if (!p) return null;
    const pref: Record<string, unknown> = { ...p.preferencias };
    for (const [k, v] of Object.entries(cambios.preferencias ?? {})) v === null ? delete pref[k] : (pref[k] = v);
    Preferencias.partial().parse(pref);
    let padre = p.padreId;
    if (cambios.padreId !== undefined) {
      if (cambios.padreId !== null) {
        if (!this.obtener(cambios.padreId)) throw new Error('El perfil base no existe');
        if (cambios.padreId === id || this.descendientes(id).includes(cambios.padreId)) throw new Error('Un perfil no puede basarse en sí mismo ni en uno que depende de él');
      }
      padre = cambios.padreId;
    }
    this.db.prepare('UPDATE perfil SET nombre=?, preferencias=?, padre_id=? WHERE id=?').run(cambios.nombre?.trim() || p.nombre, JSON.stringify(pref), padre, id);
    return this.obtener(id);
  }

  /** Perfiles que se basan directamente en este. */
  hijos(id: string): Perfil[] { return this.listar().filter((p) => p.padreId === id); }

  /** Todos los ids que dependen de este, a cualquier profundidad. */
  descendientes(id: string): string[] {
    const out: string[] = [];
    for (const h of this.hijos(id)) out.push(h.id, ...this.descendientes(h.id));
    return out;
  }

  /** Borra el perfil con sus enlaces y llaves propias. No borra si otros perfiles se basan en él. */
  borrar(id: string): boolean {
    if (this.hijos(id).length) throw new Error('Otros perfiles se basan en este');
    return this.db.transaction(() => {
      this.db.prepare('DELETE FROM enlace WHERE perfil_id=?').run(id);
      this.db.prepare('DELETE FROM credencial WHERE perfil_id=?').run(id);
      return this.db.prepare('DELETE FROM perfil WHERE id=?').run(id).changes > 0;
    })();
  }

  /** Resuelve token → perfil efectivo, o null si no existe o fue revocado. */
  resolverToken(token: string): PerfilEfectivo | null {
    const h = hash(token);
    const r = this.db.prepare('SELECT perfil_id FROM enlace WHERE token_hash=? AND revocado IS NULL').get(h) as any;
    if (!r) return null;
    this.db.prepare('UPDATE enlace SET ultimo_uso=? WHERE token_hash=?').run(Date.now(), h);
    return this.efectivo(r.perfil_id);
  }

  /** Llaves de toda la instalación: proveedor y sus últimos 4 caracteres (nunca la llave completa). */
  credencialesCasa(): { proveedor: string; final: string }[] {
    const filas = this.db.prepare("SELECT proveedor, dato FROM credencial WHERE perfil_id='' AND proveedor NOT LIKE 'addon:%' ORDER BY proveedor").all() as { proveedor: string; dato: Buffer }[];
    return filas.map((f) => { const v = this.descifrar(f.dato); return { proveedor: f.proveedor, final: v.slice(-4) }; });
  }

  /**
   * Addons generales (Stremio, «custom» de core). El enlace puede llevar llaves, así que se
   * guarda cifrado como credencial `addon:<id>` de la instalación; nunca se devuelve al panel.
   */
  guardarAddonCasa(id: string, nombre: string, url: string, timeout = 7000, opciones: Record<string, unknown> = {}) {
    if (!/^[a-z0-9-]{1,40}$/.test(id)) throw new Error('id de addon inválido');
    if (!/^https?:\/\/.+\/manifest\.json$/.test(url)) throw new Error('el enlace debe terminar en /manifest.json');
    this.guardarCredencial(`addon:${id}`, JSON.stringify({ nombre, url, timeout, opciones }));
  }

  /** Cambia nombre, tiempo máximo, opciones o enlace de un addon predeterminado (sin devolver nunca el enlace). */
  actualizarAddonCasa(id: string, cambios: { nombre?: string; timeout?: number; opciones?: Record<string, unknown>; url?: string }): boolean {
    const v = this.credencialDe(`addon:${id}`, '');
    if (!v) return false;
    const a = JSON.parse(v);
    this.guardarAddonCasa(id, cambios.nombre?.trim() || a.nombre, cambios.url?.trim() || a.url, cambios.timeout ?? a.timeout, { ...(a.opciones ?? {}), ...(cambios.opciones ?? {}) });
    return true;
  }

  /** Addons generales sin el enlace: id, nombre, servidor y tiempo máximo. */
  addonsCasa(): { id: string; nombre: string; servidor: string; timeout: number; opciones: Record<string, unknown> }[] {
    const filas = this.db.prepare("SELECT proveedor, dato FROM credencial WHERE perfil_id='' AND proveedor LIKE 'addon:%' ORDER BY proveedor").all() as { proveedor: string; dato: Buffer }[];
    return filas.map((f) => { const a = JSON.parse(this.descifrar(f.dato)); return { id: f.proveedor.slice(6), nombre: a.nombre, servidor: new URL(a.url).hostname, timeout: a.timeout, opciones: (a.opciones ?? {}) as Record<string, unknown> }; });
  }

  quitarCredencial(proveedor: string, perfilId: string | null = null): boolean {
    return this.db.prepare('DELETE FROM credencial WHERE proveedor=? AND perfil_id=?').run(proveedor, perfilId ?? '').changes > 0;
  }

  /** Revoca todos los enlaces activos. Devuelve cuántos. */
  revocarTodos(): number {
    return this.db.prepare('UPDATE enlace SET revocado=? WHERE revocado IS NULL').run(Date.now()).changes;
  }

  enlacesActivos(): number {
    return (this.db.prepare('SELECT COUNT(*) n FROM enlace WHERE revocado IS NULL').get() as any).n;
  }

  /** Copia consistente de la base (las llaves siguen cifradas; sin SECRET_KEY no se leen). */
  respaldar(destino: string): Promise<unknown> { return this.db.backup(destino); }

  /** Todos los perfiles, o solo los de una cuenta. */
  listar(cuentaId?: string): Perfil[] {
    const filas = cuentaId ? this.db.prepare('SELECT id FROM perfil WHERE cuenta_id=? ORDER BY creado').all(cuentaId) : this.db.prepare('SELECT id FROM perfil ORDER BY creado').all();
    return (filas as any[]).map((r) => this.obtener(r.id)!);
  }
}

export interface Enlace { id: string; cliente: string | null; creado: number; ultimoUso: number | null; token: string | null }

const hash = (t: string) => createHash('sha256').update(t).digest('hex');
