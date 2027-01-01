/**
 * Precalentamiento: trabajo de madrugada para que de día todo salga al momento. Se ajusta en
 * Panel → Ajustes → Precalentamiento.
 *  - Catálogos: pide una vez por noche los de todos los perfiles (solo se renueva lo que ya caducó).
 *  - Siguiente episodio: deja listas las versiones de lo que sigue cada perfil.
 *  - Lo que agreguen las extensiones.
 */
import fs from 'node:fs';
import path from 'node:path';
import type { Html } from '@aionexus/ui';
import type { UtilesAjustes } from './extensiones.js';
import { horaLocal } from './listas-finales.js';

export interface AjustesPrecalentamiento { activo: boolean; desde: number; hasta: number; catalogos: boolean; siguientes: boolean }
export const PREDETERMINADO: AjustesPrecalentamiento = { activo: false, desde: 1, hasta: 6, catalogos: true, siguientes: true };
export interface Noche { dia: string; catalogos?: number; t: number }
export interface TareaNocturna {
  turno(seguir: () => boolean): Promise<void>;
  /** Campos dentro del formulario del precalentamiento, y lo que se guarda de ellos. */
  formulario(): Html | ''; cambiar(b: Record<string, string>): void;
  /** Avance, debajo del formulario. */
  avance(u: UtilesAjustes): Html | '';
}
export interface Dependencias {
  data: string; zona: string;
  catalogos(seguir: () => boolean): Promise<number>;
  siguientes(hasta: number): Promise<void>;
  /** Trabajo de las extensiones, al final. */
  despues?(seguir: () => boolean): Promise<void>;
  ahora?: () => number;
}

export class Precalentamiento {
  private d: { ajustes: AjustesPrecalentamiento; noches: Noche[] };
  private archivo: string;
  private corriendo = false;
  constructor(private o: Dependencias) {
    this.archivo = path.join(o.data, 'precalentamiento.json');
    let d: any; try { d = JSON.parse(fs.readFileSync(this.archivo, 'utf8')); } catch { /* primera vez */ }
    this.d = { ...d, ajustes: { ...PREDETERMINADO, ...d?.ajustes }, noches: d?.noches ?? [] };
  }
  get ajustes() { return { ...this.d.ajustes }; }
  get enMarcha() { return this.corriendo; }
  cambiar(c: Partial<AjustesPrecalentamiento>) { this.d.ajustes = { ...this.d.ajustes, ...c }; this.guardar(); }
  private ahora() { return (this.o.ahora ?? Date.now)(); }
  private guardar() { const tmp = this.archivo + '.tmp'; fs.writeFileSync(tmp, JSON.stringify(this.d)); fs.renameSync(tmp, this.archivo); }
  private enHorario() { const { hora } = horaLocal(this.ahora(), this.o.zona), { desde, hasta } = this.d.ajustes; return hora >= desde && hora < hasta; }

  /** Se llama cada pocos minutos: solo trabaja en su horario, y tras un reinicio sigue donde iba. */
  async turno(): Promise<void> {
    if (this.corriendo || !this.d.ajustes.activo || !this.enHorario()) return;
    this.corriendo = true;
    try {
      const { dia } = horaLocal(this.ahora(), this.o.zona);
      let n = this.d.noches.find((x) => x.dia === dia);
      if (!n) { n = { dia, t: this.ahora() }; this.d.noches = [...this.d.noches, n].slice(-30); this.guardar(); }
      const seguir = () => this.d.ajustes.activo && this.enHorario();
      if (this.d.ajustes.catalogos && n.catalogos == null) { const c = await this.o.catalogos(seguir); if (seguir()) { n.catalogos = c; this.guardar(); } }
      if (this.d.ajustes.siguientes && seguir()) await this.o.siguientes(this.d.ajustes.hasta);
      if (seguir()) await this.o.despues?.(seguir);
    } finally { this.corriendo = false; }
  }
}
