import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import * as u from './uint8-util/index.js';
import fetch, { Headers } from './cross-fetch-ponyfill/index.js';
const pedir = createRequire(import.meta.url);

test('países de ISO 3166-1', () => {
  const pais = pedir('./country-iso-2-to-3');
  assert.deepEqual(['MX', 'US', 'JP', 'ES', 'GB', 'CW', 'XK', 'ZZ', 'mx'].map(pais), ['MEX', 'USA', 'JPN', 'ESP', 'GBR', 'CUW', 'XKX', undefined, undefined]);
});

test('bytes y texto', async () => {
  const t = 'ñandú 😀', b = u.text2arr(t);
  assert.equal(u.arr2text(b), t);
  assert.deepEqual(u.hex2arr(u.arr2hex(b)), b);
  assert.deepEqual(u.base2arr(u.arr2base(b)), b);
  // Una vista parcial no arrastra el resto del búfer.
  assert.equal(u.arr2hex(new Uint8Array([1, 2, 3, 4]).subarray(1, 3)), '0203');
  assert.deepEqual(u.concat([[1], new Uint8Array([2, 3])]), new Uint8Array([1, 2, 3]));
  assert.equal(await u.hash('abc', 'hex'), 'a9993e364706816aba3e25717850c26c9cd0d89d');
  assert.equal((await u.hash(new Uint8Array([97, 98, 99]))).length, 20);
  assert.ok(u.equal(b, u.text2arr(t)) && !u.equal(b, u.text2arr('x')));
  assert.equal(pedir('./byte-length').byteLength(t), b.length);
});

test('registro vacío, funciones fijas y fetch de Node', () => {
  const r = pedir('./abstract-logging'), f = pedir('./boolbase');
  for (const n of ['fatal', 'error', 'warn', 'info', 'debug', 'trace']) assert.equal(r[n]('x'), undefined);
  assert.deepEqual([f.trueFunc(), f.falseFunc(), Object.keys(r)], [true, false, []]);
  assert.equal(fetch, globalThis.fetch);
  assert.equal(Headers, globalThis.Headers);
});
