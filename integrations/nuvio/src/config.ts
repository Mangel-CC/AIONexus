/** Configuración compartida por el cliente de perfiles y el lector de metadatos. */
function destino(env: NodeJS.ProcessEnv) {
  const api = env.NUVIO_API_URL?.trim().replace(/\/+$/, '');
  const clave = env.NUVIO_PUBLISHABLE_KEY?.trim();
  if (!api || !clave || !URL.canParse(api)) return;
  const u = new URL(api);
  if (!/^https?:$/.test(u.protocol) || u.username || u.password || u.search || u.hash) return;
  return { api, clave };
}

export const nuvioConfigurado = (env = process.env) => !!destino(env);

export function conexionNuvio() {
  const config = destino(process.env);
  if (!config) throw new Error('Nuvio requiere NUVIO_API_URL y NUVIO_PUBLISHABLE_KEY');
  return config;
}
