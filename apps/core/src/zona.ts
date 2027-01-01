/** Zona horaria de la instalación: la elegida en Panel → Ajustes; si no, ZONA_HORARIA, TZ o la del sistema. */
const valida = (z?: string | null): z is string => { if (!z) return false; try { new Intl.DateTimeFormat('en', { timeZone: z }); return true; } catch { return false; } };
const INICIAL = [process.env.ZONA_HORARIA, process.env.TZ, Intl.DateTimeFormat().resolvedOptions().timeZone].find(valida) ?? 'UTC';
let elegida: string | undefined;
export const zona = () => elegida ?? INICIAL;
export function ponerZona(z?: string | null): boolean { if (!valida(z)) return false; elegida = z; return true; }
export const zonas = () => [...new Set([zona(), 'UTC', ...Intl.supportedValuesOf('timeZone')])];
/** Momento en que empezó el mes actual en esa zona. */
export function inicioDeMes(ahora: number, z = zona()): number {
  const v = (t: number) => Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: z, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(t).map((p) => [p.type, Number(p.value)]));
  const { year, month } = v(ahora), utc = Date.UTC(year, month - 1, 1);
  const l = v(utc), desfase = Date.UTC(l.year, l.month - 1, l.day, l.hour, l.minute) - utc;
  return utc - desfase;
}

let formato = 'es';
export const formatoFecha = () => formato;
export function ponerFormato(valor?: string | null) {
  if (!valor || !/^[a-z]{2}(-[A-Z]{2})?$/.test(valor) || !Intl.DateTimeFormat.supportedLocalesOf(valor).length) return false;
  formato = valor;
  return true;
}
