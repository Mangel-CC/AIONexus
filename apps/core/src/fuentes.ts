/**
 * Addons de streams que se pueden activar por perfil: los incluidos en AIOStreams core
 * (por su tipo de preset) y los generales («casa:<id>», enlace cifrado en Perfiles).
 */
export interface AddonDisponible { id: string; nombre: string; origen: string }

export const ADDONS_INCLUIDOS: AddonDisponible[] = [
  { id: 'torrentio', nombre: 'Torrentio', origen: 'Incluido' },
  { id: 'comet', nombre: 'Comet', origen: 'Incluido' },
  { id: 'stremthruStore', nombre: 'StremThru Store', origen: 'Incluido' },
  // Integrados: los sirve este mismo servidor en /builtins/… (indexadores públicos; con TorBox, su caché).
  { id: 'knaben', nombre: 'Knaben', origen: 'Incluido' },
  { id: 'eztv', nombre: 'EZTV', origen: 'Incluido' },
  { id: 'seadex', nombre: 'SeaDex', origen: 'Incluido' },
  { id: 'torrent-galaxy', nombre: 'TorrentGalaxy', origen: 'Incluido' },
  { id: 'therarbg', nombre: 'TheRARBG', origen: 'Incluido' },
];

/**
 * Fuera: Zilean (servicio externo que necesita su propia instancia), nekoBT (necesita llave de cuenta) y
 * The Pirate Bay (apibay rechaza algunas direcciones de centros de datos).
 */

/** Disponibles = incluidos + los generales. */
export function addonsDisponibles(casa: { id: string; nombre: string; servidor: string }[]): AddonDisponible[] {
  return [...ADDONS_INCLUIDOS, ...casa.map((a) => ({ id: `casa:${a.id}`, nombre: a.nombre, origen: a.servidor }))];
}

/** Activa o desactiva un addon (al activar va al final; los desconocidos no se agregan). */
export function alternarAddon(lista: string[], id: string, activo: boolean, disponibles: AddonDisponible[]): string[] {
  const sin = lista.filter((x) => x !== id);
  if (!activo) return sin;
  return disponibles.some((d) => d.id === id) ? [...sin, id] : lista;
}
