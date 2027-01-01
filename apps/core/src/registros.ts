/**
 * Registros sin datos de acceso. El enlace de un perfil va en la ruta y muchas llaves en la consulta, así que
 * de cada petición se anota el método y la plantilla de la ruta, y de cualquier texto se ocultan esas partes.
 */
const CLAVES = /([?&"'\s](?:[a-z_]*(?:api_?key|access_?key|token|secret|password|passwd|contrasena|clave|auth|sig|signature|hash)|key|code|d|f|u|url)=)[^&\s"'<>\\]+/gi;
/** Un tramo de dirección largo y sin palabras: enlaces de perfil, llaves, configuraciones codificadas. */
const TRAMO = /(?<=\/)(?=[^/?#\s"'\\]*\d)(?=[^/?#\s"'\\]*[a-z])[\w~%+=.:|-]{20,}(?=[/?#\s"'\\]|$)/gi;
const RUTAS = /(\/(?:p|tv|interno|invitacion|compartir|descargas?)\/)(?!:)[^/?#\s"'\\]+/gi;
/** Campos de JSON, objetos impresos por Node y cabeceras con datos de acceso. */
const CAMPOS = /([\w-]*(?:api[_-]?key|access[_-]?key|token|secret|password|passwd|contrasena|authorization|cookie|panel_clave|claveinterna)\\*["']?\s*:\s*\\*["'])[^"'\\]+/gi;
const CABECERAS = /\b(authorization|(?:set-)?cookie|x-[a-z-]*(?:key|token))(\s*:\s*)[^\s"'\\][^\r\n"'\\]*/gi;
const ESQUEMAS = /\b(Bearer|Basic)\s+[\w.~+/=-]{8,}/gi;
export function limpiar(texto: string): string {
  if (!/[/=@:]|eyJ|Bearer|Basic/i.test(texto)) return texto;
  return texto.replace(CAMPOS, '$1…').replace(CABECERAS, '$1$2…').replace(ESQUEMAS, '$1 …')
    .replace(/(:\/\/)[^/\s"'@]+@/g, '$1…@').replace(/\beyJ[\w-]{8,}(?:\.[\w-]+){0,2}/g, '…')
    .replace(CLAVES, '$1…').replace(RUTAS, '$1…').replace(TRAMO, '…');
}

/** Opciones de registro de Fastify. */
export const registroHttp = (nivel: string) => ({
  level: nivel,
  stream: { write: (s: string) => void process.stdout.write(s) },
  serializers: {
    req: (r: any) => ({ method: r.method, ruta: r.routeOptions?.url ?? 'sin ruta' }),
  },
});

/** Pasa por `limpiar` todo lo que escriban este proceso y sus módulos en la salida. */
export function limpiarSalida(salidas: NodeJS.WriteStream[] = [process.stdout, process.stderr]) {
  for (const s of salidas) {
    const escribir = s.write.bind(s) as any;
    s.write = ((dato: any, ...resto: any[]) => escribir(typeof dato === 'string' ? limpiar(dato) : Buffer.isBuffer(dato) || dato instanceof Uint8Array ? limpiar(Buffer.from(dato).toString('utf8')) : dato, ...resto)) as any;
  }
}
