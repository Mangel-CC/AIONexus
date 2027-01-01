// Reemplazo propio de AIONexus (AGPL-3.0) del módulo FSL `jellyfin/bulkMarks`, que no se distribuye.
// Tiempo mínimo entre dos «visto» del mismo título para contarlo como volver a verlo: la mitad de su duración
// (mínimo 30 min si no se sabe). Solo lo usa el seguimiento de reproducciones, que AIONexus no activa.
export function rewatchGapMs(durationMs: number): number {
  return durationMs > 0 ? Math.max(durationMs / 2, 30 * 60e3) : 6 * 3600e3;
}
