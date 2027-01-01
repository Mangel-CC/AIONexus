// Reemplazo propio de AIONexus (AGPL-3.0) de un módulo FSL de AIOMetadata que no se distribuye.
// Colecciones de Jellyfin: AIONexus no las usa; todo responde vacío.
export const builderCollections = (_config: unknown): any[] => [];
export const collectionById = (..._a: unknown[]): any => null;
export const folderById = (..._a: unknown[]): any => null;
export const imageOf = (..._a: unknown[]): string | undefined => undefined;
export const animatedPosterOf = (..._a: unknown[]): string | undefined => undefined;
export const visibleSources = (..._a: unknown[]): any[] => [];
