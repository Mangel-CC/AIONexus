// Reemplazo propio de AIONexus (AGPL-3.0) de un módulo FSL de AIOMetadata que no se distribuye.
export interface CatalogRef { [k: string]: unknown }
export async function getCatalogs(..._a: unknown[]): Promise<CatalogRef[]> { return []; }
