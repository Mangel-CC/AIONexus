import test from 'node:test';
import assert from 'node:assert/strict';
import { ajena, directa, origen } from './local.js';

const req = (ip: string, headers: Record<string, string> = {}) => ({ ip, headers }) as any;

test('directa: solo el propio equipo y sin proxy de por medio', () => {
  for (const ip of ['127.0.0.1', '::1', '::ffff:127.0.0.1']) assert.equal(directa(req(ip)), true);
  assert.equal(directa(req('203.0.113.7')), false);
  for (const h of ['x-forwarded-for', 'x-real-ip', 'forwarded', 'via']) assert.equal(directa(req('127.0.0.1', { [h]: 'x' })), false);
});

test('origen: detrás de un proxy propio cuenta la última dirección; de fuera no se cree la cabecera', () => {
  assert.equal(origen(req('127.0.0.1', { 'x-forwarded-for': '9.9.9.9, 203.0.113.7' })), '203.0.113.7');
  assert.equal(origen(req('203.0.113.7', { 'x-forwarded-for': '9.9.9.9' })), '203.0.113.7');
  assert.equal(origen(req('::1')), '::1');
});

test('ajena: formularios enviados desde otra página', () => {
  const B = 'https://nexus.example', a = (h: Record<string, string>) => ajena(req('', { host: 'interno:3000', ...h }), B);
  for (const s of ['cross-site', 'same-site']) assert.equal(a({ 'sec-fetch-site': s }), true);
  for (const s of ['same-origin', 'none']) assert.equal(a({ 'sec-fetch-site': s }), false);
  assert.equal(a({ origin: B }), false);
  assert.equal(a({ origin: 'http://interno:3000' }), false);
  for (const o of ['https://otro.example', 'null']) assert.equal(a({ origin: o }), true);
  assert.equal(a({}), false);
});
