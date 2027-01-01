// Reemplazo propio de AIONexus (AGPL-3.0) del módulo FSL `jellyfin/viewer`, que no se distribuye.
// AIONexus no usa el modo «espectador» de Jellyfin: la función solo ejecuta lo que recibe.
export async function runInViewerScope<T>(_viewer: unknown, fn: () => Promise<T> | T): Promise<T> {
  return fn();
}
