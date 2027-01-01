import test, { type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { channel } from 'node:diagnostics_channel';
import { catalogoEstrenos } from './estrenos-anime.js';
import { ANIME_NUEVO, PREDEFINIDOS, catalogo, catalogosManifest, esEspecial } from './index.js';
import { fechasAnime } from './fechas-anime.js';
import { hora } from './anime.js';

const hoy = Date.parse('2026-10-18T12:00:00Z');
const iso = (n: number) => new Date(hoy + n * hora).toISOString();
const serie = (id: number) => ({ id, name: `Serie ${id}`, popularity: id + 10 });
const ep = (n: number, fecha: string, temporada = 2) => ({ episode_number: n, season_number: temporada, air_date: fecha });
const detalle = (id: number) => ({ external_ids: { imdb_id: `tt100${id}` }, last_episode_to_air: ep(1,iso(-168)),
  next_episode_to_air: ep(2,iso(2)), seasons: [{season_number:1,episode_count:10},{season_number:2,episode_count:3}] });

function simular(t: TestContext, responder: (u: URL, id: number) => any) {
  let n = 0, activas = 0, max = 0;
  t.mock.method(globalThis, 'fetch', async (u: string) => {
    const url = new URL(u);
    n++;
    max = Math.max(max, ++activas);
    await Promise.resolve();
    activas--;
    const r = responder(url, Number(url.pathname.split('/')[3]));
    return r instanceof Response ? r : Response.json(r);
  });
  return () => ({ n, max });
}

test('serie única, fechas corregidas, varias temporadas, futuros y desempate por popularidad', async t => {
  const anterior = process.env.ANIME_DATES_API_URL;
  process.env.ANIME_DATES_API_URL = 'https://fechas.invalid';
  t.after(() => { if (anterior) process.env.ANIME_DATES_API_URL = anterior; else delete process.env.ANIME_DATES_API_URL; });
  const cuenta = simular(t, (url,id) => {
    const q = url.searchParams;
    if (url.pathname === '/3/discover/tv') {
      assert.equal(q.get('air_date.gte'),'2026-10-04');
      assert.equal(q.get('air_date.lte'),'2026-10-25');
      assert.equal(q.get('with_genres'),'16');
      assert.equal(q.get('with_original_language'),'ja');
      return { total_pages:2, results: (q.get('page') === '1' ? [1,2,3] : [3,4,5]).map(serie) };
    }
    if (url.pathname === '/episode-info') {
      const i = Number(q.get('imdb')!.slice(-1));
      return { ok:true, season:2, episodes:[
        { episode: 1, airDate: iso(i === 4 ? 1 : -6) },
        { episode: 2, airDate: iso([0,-2,-1,-2,2,-3][i]) },
        { episode: 3, airDate: iso(5) },
      ] };
    }
    return detalle(id);
  });
  const leer = catalogoEstrenos(() => hoy);
  const lista = await leer('k','es-MX',fechasAnime);
  assert.deepEqual(lista.map(x => x.id),[2,3,1,5]);
  assert.equal(lista[0].estreno,hoy-hora);
  assert.equal(cuenta().n,12);
  assert.ok(cuenta().max <= 3);
});

test('sin fuente de fechas, se espera a que termine un día sin hora y se recupera el anterior', async t => {
  simular(t,(url,id) => {
    if (url.pathname === '/3/discover/tv') return {results:[1,2,3].map(serie)};
    if (url.pathname.endsWith('/season/2')) return { episodes:[ep(1,'2026-10-11'),ep(2,'2026-10-18')] };
    if (id === 1) return {last_episode_to_air:ep(2,'2026-10-18')};
    if (id === 2) return {last_episode_to_air:null,next_episode_to_air:ep(1,iso(1))};
    return {last_episode_to_air:ep(1,iso(-2)),next_episode_to_air:ep(2,iso(1))};
  });
  assert.deepEqual((await catalogoEstrenos(() => hoy)('k','fr-FR')).map(x => x.id),[3,1]);
});

test('una lista por idioma, 21 candidatos, una sola renovación en segundo plano y pausa compartida', async t => {
  let reloj = hoy, fallo = false, fechas = 0;
  const cuenta = simular(t,(url,id) => {
    if (fallo) return new Response(null,{status:429,headers:{'retry-after':'7200'}});
    if (url.pathname === '/3/discover/tv') return {total_pages:2,results:url.searchParams.get('page') === '1'
      ? Array.from({length:20},(_,i)=>serie(i+1)) : [serie(21)]};
    return detalle(id);
  });
  const obtener = catalogoEstrenos(() => reloj);
  const leer = (esperar = false, idioma = 'it-IT') => obtener('k',idioma,async () => {
    fechas++;
    return [{temporada:2,episodio:1,fecha:iso(-1)}];
  },esperar);
  const [a,b] = await Promise.all([leer(),leer()]);
  assert.equal(a,b);
  assert.equal(cuenta().n,23);
  assert.equal(fechas,21);
  reloj += hora-1;
  assert.equal(await leer(),a);
  assert.equal(cuenta().n,23);
  reloj++;
  assert.equal(await leer(),a);
  await leer(true);
  assert.equal(cuenta().n,25);
  assert.equal(fechas,42);
  fallo = true;
  reloj += hora;
  assert.deepEqual(await leer(true),a);
  reloj += hora;
  await assert.rejects(leer(true,'de-DE'));
  assert.equal(cuenta().n,26);
  reloj += hora;
  fallo = false;
  assert.equal((await leer(true,'de-DE')).length,21);
});

test('sin lista previa no se guarda un fallo de fechas y después se conserva la última lista buena', async t => {
  let reloj = hoy, caida = true;
  simular(t,(url,id) => url.pathname === '/3/discover/tv' ? {results:[serie(1)]} : detalle(id));
  const obtener = catalogoEstrenos(() => reloj);
  const leer = () => obtener('k','ja-JP',async () => {
    if (caida) throw Object.assign(new Error('fechas'),{retryAfter:new Date(reloj + 2*hora).toUTCString()});
    return [{ temporada:2, episodio:1, fecha:iso(-1) }];
  },true);
  await assert.rejects(leer());
  caida = false;
  reloj += hora;
  await assert.rejects(leer());
  reloj += hora;
  const lista = await leer();
  assert.equal(lista.length,1);
  reloj += hora;
  caida = true;
  assert.equal(await leer(),lista);
});

test('la proyección compartida informa del límite de fechas sin consultar la red',async t => {
  const anterior = process.env.ANIME_DATES_API_URL;
  process.env.ANIME_DATES_API_URL = 'https://fechas.invalid';
  t.after(() => { if (anterior) process.env.ANIME_DATES_API_URL = anterior; else delete process.env.ANIME_DATES_API_URL; });
  simular(t,url => {
    channel('undici:request:headers').publish({request:{origin:url.origin,path:url.pathname+url.search},
      response:{statusCode:429,headers:[Buffer.from('Retry-After'),Buffer.from('8200')]}});
    return new Response(null,{status:429});
  });
  await assert.rejects(fechasAnime('tt9999',detalle(1)),{retryAfter:'8200'});
});

test('predefinido apagado, manifiesto, paginación, idioma, arte e id IMDb', async t => {
  t.mock.timers.enable({apis:['Date'],now:Date.parse('2025-02-01T13:00:00Z')});
  const prev = {...process.env};
  t.after(() => { process.env = prev; });
  delete process.env.ANIME_DATES_API_URL;
  delete process.env.HOST_NAME;
  const def = PREDEFINIDOS.find(x=>x.id===ANIME_NUEVO)!;
  assert.equal(def.enabled,false);
  assert.ok(esEspecial(def.id));
  const perfil = (lista: any[]) => ({efectivas:{catalogos:lista,idiomas:[],idiomaMetadatos:'it-IT'}}) as any;
  const p = perfil([{...def,showInHome:true}]);
  assert.deepEqual((await catalogosManifest(p,{}))[0].extra,[{name:'skip'}]);
  const leer = (skip: number, usuario = p) => catalogo(usuario,{tmdb:'k'},'series',def.id,{skip:String(skip)});
  const cuenta = simular(t,(u,id) => {
    assert.equal(u.searchParams.get('language'),'it-IT');
    if (u.pathname === '/3/discover/tv') return {results:Array.from({length:21},(_,i)=>({...serie(i+1),poster_path:'/p.jpg'}))};
    return {...detalle(id),last_episode_to_air:ep(1,'2025-02-01T12:00:00Z'),next_episode_to_air:null};
  });
  assert.deepEqual(await leer(0,perfil([])),{metas:[]});
  assert.deepEqual(await leer(-1),{metas:[]});
  assert.equal(cuenta().n,0);
  const primera = await leer(0), segunda = await leer(20);
  assert.equal(primera.metas.length,20);
  assert.equal(segunda.metas.length,1);
  assert.match(primera.metas[0].poster,/p\.jpg$/);
  assert.equal(new Set([...primera.metas,...segunda.metas].map(x=>x.id)).size,21);
  assert.ok(segunda.metas[0].id.startsWith('tt'));
  assert.equal(cuenta().n,22);
});

test('una serie sin correspondencia no impide confirmar la siguiente, incluso con el recuento atrasado', async t => {
  const prev = {...process.env};
  t.after(() => { process.env = prev; });
  process.env.ANIME_DATES_API_URL = 'https://fechas.invalid';
  simular(t,(url,id) => {
    if (url.pathname === '/3/discover/tv') return {results:[serie(110),serie(111)]};
    if (url.pathname === '/episode-info') return url.searchParams.get('imdb') === 'tt100110' ? {ok:false} :
      {ok:true,season:2,episodes:[{episode:4,airDate:iso(-1)}]};
    return detalle(id);
  });
  const lista = await catalogoEstrenos(() => hoy)('k','fr-FR',fechasAnime);
  // La que el calendario no conoce entra con la fecha de TMDB.
  assert.deepEqual(lista.map(x => [x.id, x.estreno]), [[111, hoy - hora], [110, hoy - 168 * hora]]);
});

test('sin calendario externo, si el estreno de temporada es futuro todavía cuenta la temporada anterior', async t => {
  simular(t,url => {
    if (url.pathname === '/3/discover/tv') return {results:[serie(3)]};
    if (url.pathname.endsWith('/season/1')) return {episodes:[ep(10,iso(-80),1)]};
    return {...detalle(3),last_episode_to_air:ep(1,iso(1)),next_episode_to_air:null};
  });
  const lista = await catalogoEstrenos(() => hoy)('k','fr-FR');
  assert.equal(lista[0].estreno,hoy - 80*hora);
});

test('calendario atrasado usa TMDB; con un episodio futuro manda el calendario', async t => {
  simular(t,url => url.pathname === '/3/discover/tv' ? {results:[serie(1),serie(2)]}
    : {...detalle(Number(url.pathname.split('/')[3])),last_episode_to_air:ep(9,iso(-48)),next_episode_to_air:null});
  const fechas = async (id: string) => [{temporada:2,episodio:3,fecha:iso(-90*24)}, ...(id === 'tt1002' ? [{temporada:2,episodio:4,fecha:iso(20)}] : [])];
  const lista = await catalogoEstrenos(() => hoy)('k','fr-FR',fechas);
  assert.deepEqual(lista.map(x => [x.id,x.estreno]),[[1,hoy-48*hora]]);
});

test('un fallo suelto no tira la lista y conserva esa serie; muchos fallos conservan la anterior', async t => {
  let reloj = hoy, caidas: string[] = ['tt1001'];
  simular(t,(url,id) => url.pathname === '/3/discover/tv' ? {results:[1,2,3,4,5,6].map(serie)} : detalle(id));
  const obtener = catalogoEstrenos(() => reloj);
  const leer = () => obtener('k','fr-FR',async id => {
    if (caidas.includes(id)) throw new Error('fechas');
    return [{temporada:2,episodio:1,fecha:iso(-Number(id.slice(-1)))}];
  },true);
  assert.deepEqual((await leer()).map(x => x.id),[2,3,4,5,6]);
  caidas = []; reloj += hora;
  assert.deepEqual((await leer()).map(x => x.id),[1,2,3,4,5,6]);
  caidas = ['tt1003']; reloj += hora;
  const lista = await leer();
  assert.deepEqual(lista.map(x => x.id),[1,2,3,4,5,6]);
  caidas = ['tt1001','tt1002','tt1003']; reloj += hora;
  assert.equal(await leer(),lista);
});

test('lo casi desconocido queda fuera sin pedir sus fechas', async t => {
  const cuenta = simular(t,(url,id) => url.pathname === '/3/discover/tv' ? {results:[serie(1),{...serie(2),popularity:1.3}]} : detalle(id));
  assert.deepEqual((await catalogoEstrenos(() => hoy)('k','fr-FR')).map(x => x.id),[1]);
  assert.equal(cuenta().n,2);
});
