// Reemplazo propio de AIONexus (AGPL-3.0) de un módulo FSL de AIOMetadata que no se distribuye.
// Perfiles de espectadores de Jellyfin: no hay en AIONexus (sus perfiles son propios).
export const hasNamedViewers = (..._a: unknown[]): boolean => false;
export const profileKey = (..._a: unknown[]): string => '';
export const writesTrackers = (..._a: unknown[]): boolean => false;
export const scopeConfigToProfile = <T>(config: T): T => config;
