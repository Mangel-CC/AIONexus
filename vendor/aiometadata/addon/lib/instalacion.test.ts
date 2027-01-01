import test from 'node:test';
import assert from 'node:assert/strict';
import { idiomasExcluidos, pais, zonaInstalacion } from './instalacion';
import { findSeasonalDef, isWithinWindow } from './seasonal';
import { dayKey } from './recs/rotation';

test('catálogos sin restricciones ni fuentes externas de fábrica', t => {
  const env = process.env;
  process.env = {};
  t.after(() => { process.env = env; });
  const navidad = () => findSeasonalDef('christmas') as any;
  assert.equal(idiomasExcluidos().size, 0);
  assert.equal(pais(), '');
  assert.equal(pais(' mx '), 'MX');
  assert.equal(navidad().mdblistMovies, undefined);
  assert.equal(navidad().traktMovies, undefined);
  process.env.CATALOG_EXCLUDE_LANGS = 'hi, ta, ,hi';
  assert.deepEqual([...idiomasExcluidos()], ['hi', 'ta']);
  process.env.SEASONAL_CHRISTMAS_MDBLIST = 'ejemplo/fiestas';
  assert.equal(navidad().mdblistMovies, 'ejemplo/fiestas');
  assert.equal(navidad().traktMovies, undefined);
  process.env.SEASONAL_CHRISTMAS_TRAKT = '1';
  assert.equal(navidad().traktMovies.genre, 'holiday');
  process.env.SEASONAL_CHRISTMAS_MDBLIST = 'https://example.org';
  assert.equal(navidad().mdblistMovies, undefined);
});

test('temporada y rotación siguen los cambios en Ajustes', t => {
  const env = process.env;
  process.env = {};
  t.after(() => { process.env = env; });
  const now = new Date('2026-12-01T01:00:00Z');
  const mes = { from: '12-01', to: '12-31' };
  assert.ok(isWithinWindow(mes, undefined, now));
  process.env.ZONA_HORARIA = 'America/Mexico_City';
  assert.equal(dayKey(+now), '2026-11-30');
  assert.equal(isWithinWindow(mes, undefined, now), false);
  assert.ok(isWithinWindow(mes, 'UTC', now));
  process.env.ZONA_HORARIA = 'invalida';
  assert.equal(zonaInstalacion(), 'UTC');
});
