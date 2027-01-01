/**
 * Administración mínima por terminal (la interfaz web vendrá después).
 *   admin perfil <nombre> [json-preferencias] [padreId]
 *   admin credencial <proveedor> [perfilId]        (lee el valor de la variable VALOR)
 *   admin enlace <perfilId> [cliente]
 *   admin revocar <token>
 *   admin recordar <url-o-token>            (guarda cifrado un enlace viejo para copiarlo desde el panel)
 *   admin listar
 *   admin addon-casa <id> <nombre> [timeoutMs] [json-opciones]   (lee el enlace del manifest de la variable VALOR)
 */
import { DATA, SECRET_KEY, BASE_URL } from './config.js';
import path from 'node:path';
import { Perfiles } from '@aionexus/perfiles';

const db = new Perfiles(path.join(DATA, 'aionexus.db'), SECRET_KEY);
const [cmd, a, b, c] = process.argv.slice(2);
switch (cmd) {
  case 'perfil': console.log(JSON.stringify(db.crear(a, b ? JSON.parse(b) : {}, c ?? null))); break;
  case 'credencial': {
    if (!process.env.VALOR) throw new Error('Pasa el valor en la variable VALOR');
    db.guardarCredencial(a, process.env.VALOR, b ?? null); console.log('guardada'); break;
  }
  case 'enlace': console.log(`${BASE_URL}/p/${db.crearEnlace(a, b)}/manifest.json`); break;
  case 'recordar': console.log(db.recordarEnlace(a.replace(/^.*\/p\/([^/]+)\/.*$/, '$1')) ? 'recordado' : 'sin cambios'); break;
  case 'revocar': db.revocarEnlace(a); console.log('revocado'); break;
  case 'addon-casa': {
    if (!process.env.VALOR) throw new Error('Pasa el enlace en la variable VALOR');
    db.guardarAddonCasa(a, b, process.env.VALOR, c ? Number(c) : 7000, process.argv[6] ? JSON.parse(process.argv[6]) : {}); console.log('guardado', a); break;
  }
  case 'listar': for (const p of db.listar()) console.log(JSON.stringify({ ...p, efectivas: db.efectivo(p.id)?.efectivas })); break;
  default: console.log('uso: perfil | credencial | enlace | revocar | listar');
}
