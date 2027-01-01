import path from 'node:path';
import fs from 'node:fs';
import { Cifrador } from '@aionexus/cifrado';

// Lo que se guarda solo lo lee el usuario del servidor.
process.umask(0o077);
export const DATA = process.env.AIONEXUS_DATA || path.resolve('data');
fs.mkdirSync(DATA, { recursive: true });
// La imagen enlaza ./addon/data aquí: en una instalación nueva la carpeta aún no existe.
fs.mkdirSync(path.join(DATA, 'aiometadata-cache'), { recursive: true });
// Claves en archivo (convención de Docker): NOMBRE_FILE=/ruta → process.env.NOMBRE con su contenido.
// Permite montar credenciales como archivos en lugar de pasarlas al contenedor como variables.
for (const [k, ruta] of Object.entries(process.env)) {
  const nombre = k.endsWith('_FILE') ? k.slice(0, -5) : '';
  if (nombre && ruta && !process.env[nombre] && fs.existsSync(ruta)) process.env[nombre] = fs.readFileSync(ruta, 'utf8').trim();
}
if (!process.env.SECRET_KEY || !/^[0-9a-f]{64}$/i.test(process.env.SECRET_KEY))
  throw new Error('Falta SECRET_KEY (64 caracteres hexadecimales). Genera una con: openssl rand -hex 32');
export const SECRET_KEY = process.env.SECRET_KEY;
export const BASE_URL = (process.env.BASE_URL || 'http://localhost:3000').replace(/\/$/, '');
export const PUERTO = Number(process.env.PORT || 3000);
/** Clave de la ruta de los addons integrados: el servidor se los pide a sí mismo en INTERNAL_URL. */
export const CLAVE_INTEGRADOS = new Cifrador(SECRET_KEY, 'aionexus/integrados').huella('addon');
process.env.INTERNAL_URL = `http://localhost:${PUERTO}/interno/${CLAVE_INTEGRADOS}`;
// Base interna de AIOStreams core (sus ajustes de servidor).
process.env.DATABASE_URI ??= `sqlite://${path.join(DATA, 'streams.db')}`;
// Core limita a 15 addons por configuración; AIONexus suma los generales y los de sus extensiones.
process.env.MAX_ADDONS ??= '40';
// AIOMetadata necesita HOST_NAME (URL pública) para armar enlaces.
process.env.HOST_NAME ??= BASE_URL;
/** Contraseña del panel web (/panel). Sin ella el panel queda desactivado. */
export const PANEL_CLAVE = process.env.PANEL_CLAVE || undefined;
