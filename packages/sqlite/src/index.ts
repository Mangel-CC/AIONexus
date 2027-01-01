/**
 * Apertura común de las bases SQLite de AIONexus (modo WAL) y cierre ordenado al apagar.
 *
 * En WAL lo escrito vive en el archivo `-wal` hasta un checkpoint; si el proceso muere sin cerrar la base
 * (p. ej. `docker stop` sin manejar SIGTERM), el `.db` queda incompleto y copiarlo solo no sirve de respaldo.
 * `cerrarBases()` hace el checkpoint y cierra todas las que se abrieron con `abrirBase`.
 */
import fs from 'node:fs';
import Database from 'better-sqlite3';

const abiertas = new Set<Database.Database>();

/** Abre una base en modo WAL y la anota para cerrarla al apagar. */
export function abrirBase(ruta: string): Database.Database {
  const db = new Database(ruta);
  db.pragma('journal_mode = WAL');
  if (ruta !== ':memory:') {
    abiertas.add(db);
    for (const x of ['', '-wal', '-shm']) try { fs.chmodSync(ruta + x, 0o600); } catch { /* aún no existe o es de otro usuario */ }
  }
  return db;
}

/** Pasa el WAL al archivo principal y cierra todas las bases abiertas. Devuelve cuántas cerró. */
export function cerrarBases(): number {
  let n = 0;
  for (const db of abiertas) {
    try { if (db.open) { db.pragma('wal_checkpoint(TRUNCATE)'); db.close(); n++; } } catch { /* otra conexión ocupada: se cierra igual al salir */ }
  }
  abiertas.clear();
  return n;
}
