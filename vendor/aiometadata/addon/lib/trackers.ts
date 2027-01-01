// SPDX-License-Identifier: AGPL-3.0-only
// AIONexus: registro de trackers vacío. El original (FSL-1.1-ALv2) no se distribuye.
// Sin trackers, las listas personales de Trakt/MAL/AniList/Simkl no se resuelven;
// AIONexus las ofrecerá con sus propios conectores más adelante.
export interface TrackerAccount { key: string; master: string; fields?: string[] }
export interface Tracker { id: string; account: TrackerAccount; ownList: (id: string, catalog: any) => boolean }
// Los servicios existen (otras partes los recorren), pero su interruptor apunta a un campo que nunca está
// encendido: el seguimiento de lo visto queda apagado y sus listas personales no se ofrecen.
const APAGADO = '__aionexusSinSeguimiento';
const sinSeguimiento = (id: string, key = id): Tracker => ({ id, account: { key, master: APAGADO }, ownList: () => false });
export const TRACKERS: Record<string, Tracker> = Object.fromEntries(['simkl', 'anilist', 'mal', 'mdblist', 'publicmetadb', 'trakt'].map((id) => [id, sinSeguimiento(id)]));
