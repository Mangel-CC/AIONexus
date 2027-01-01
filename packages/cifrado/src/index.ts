import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes } from 'node:crypto';

/**
 * Cifrado simétrico AES-256-GCM con una clave derivada de SECRET_KEY y un contexto
 * (cada uso tiene su propio contexto, así una clave no sirve para otro propósito).
 * Formato: iv(12) ‖ cifrado ‖ tag(16).
 */
export class Cifrador {
  private clave: Buffer;
  constructor(secreto: string, contexto: string) {
    this.clave = createHash('sha256').update(`${contexto}:${secreto}`).digest();
  }

  cifrar(valor: string): Buffer {
    const iv = randomBytes(12);
    const c = createCipheriv('aes-256-gcm', this.clave, iv);
    return Buffer.concat([iv, c.update(valor, 'utf8'), c.final(), c.getAuthTag()]);
  }

  descifrar(dato: Buffer): string {
    const d = createDecipheriv('aes-256-gcm', this.clave, dato.subarray(0, 12));
    d.setAuthTag(dato.subarray(dato.length - 16));
    return Buffer.concat([d.update(dato.subarray(12, dato.length - 16)), d.final()]).toString('utf8');
  }

  /** Identificador opaco y estable para un valor (HMAC), apto para URLs. */
  huella(valor: string, largo = 22): string {
    return createHmac('sha256', this.clave).update(valor).digest('base64url').slice(0, largo);
  }
}
