// Inventario de los paquetes realmente instalados, incluidos binarios opcionales.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
const { paquetes: referencias, textos: originales, libvips } = JSON.parse(fs.readFileSync(new URL('./terceros.json', import.meta.url)));
const reconocidas = new Set([
  'MIT','ISC','Apache-2.0','BSD-2-Clause','BSD-3-Clause','0BSD','Artistic-2.0','BlueOak-1.0.0',
  'CC0-1.0','CC-BY-3.0','LGPL-3.0-or-later','MIT AND OFL-1.1','(MIT OR WTFPL)','(BSD-2-Clause OR MIT OR Apache-2.0)',
]);
const pendientes = [];
const nativos = [];
const fuentes = {
  'better-sqlite3': 'https://github.com/WiseLibs/better-sqlite3',
  bcrypt: 'https://github.com/kelektiv/node.bcrypt.js',
  '@img/sharp-linux': 'https://github.com/lovell/sharp',
  '@img/sharp-libvips': 'https://github.com/lovell/sharp-libvips',
  '@esbuild/': 'https://github.com/evanw/esbuild',
  '@napi-rs/canvas-': 'https://github.com/Brooooooklyn/canvas',
  '@antoniomuso/lz4-napi-': 'https://github.com/antoniomuso/lz4-napi',
};
const run = (cmd, ...args) => execFileSync(cmd, args, { encoding: 'utf8' });
fs.mkdirSync('avisos', { recursive: true });
const paquetes = [];
const textos = fs.openSync('avisos/npm.txt', 'w');
function visitar(dir) {
  const entradas = fs.readdirSync(dir, { withFileTypes: true });
  if (entradas.some(x => x.isFile() && x.name === 'package.json')) {
    const p = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8'));
    if (p.name && p.version) {
      const archivos = entradas.filter(x => x.isFile() && /^(licen[sc]e|notice|copyright|copying|third.party)([._-]|$)/i.test(x.name));
      const id = `${p.name}@${p.version}`;
      // Los binarios de cada arquitectura comparten autor y licencia.
      const comun = id.replace('linux-x64', 'linux-arm64');
      const licencia = p.license ?? (Array.isArray(p.licenses) && p.licenses.length === 1 &&
        p.licenses[0]?.type === 'Apache 2.0' ? 'Apache-2.0' : null);
      if (!reconocidas.has(licencia))
        throw new Error(`Licencia no revisada: ${id} (${dir})`);
      const registro = { nombre:p.name, version:p.version, licencia, ruta:dir, avisos:archivos.map(x => x.name) };
      paquetes.push(registro);
      const autor = typeof p.author === 'string' ? p.author.split('<')[0].trim() : p.author?.name;
      const repo = typeof p.repository === 'string' ? p.repository : p.repository?.url;
      const escribir = (origen, texto) => {
        if (!texto) throw new Error(`Aviso vacío: ${id}`);
        registro.avisos.push(origen);
        fs.writeSync(textos, `\n--- ${id} / ${origen} ---\n${texto}\n`);
      };
      if (!archivos.length) {
        const r = referencias[comun];
        const origen = r?.origen || repo;
        Object.assign(registro, { autor, origen });
        fs.writeSync(textos, `\n${id} · ${licencia} · ${autor ?? ''} · ${origen ?? dir}\n`);
        let motivo = r?.nota;
        if (r?.texto) escribir(origen, originales[r.texto]);
        else if (/^@img\/sharp-libvips-/.test(p.name)) {
          // El repositorio de compilación es Apache, no es la licencia del binario.
          for (const f of ['README.md','versions.json']) escribir(f, fs.readFileSync(path.join(dir,f),'utf8'));
          if (p.version !== libvips.version) throw new Error('Revisar fuentes de libvips para ' + id);
          escribir(libvips.receta,libvips.fuentesLGPL.join('\n'));
          escribir('LGPL-3',fs.readFileSync('/usr/share/common-licenses/LGPL-3','utf8'));
        } else {
          const readme = entradas.find(x => x.isFile() && /^readme\.md$/i.test(x.name));
          const contenido = readme && fs.readFileSync(path.join(dir,readme.name),'utf8');
          if (contenido && /permission is hereby granted/i.test(contenido)) {
            const inicio = contenido.search(/^(?:#+\s*)?license\s*$|^copyright/im);
            escribir(readme.name,contenido.slice(Math.max(0,inicio)));
          }
          if (!motivo && !registro.avisos.length) motivo = 'Sin licencia separada ni permiso completo en README. Revisar la versión en origen.';
        }
        if (motivo) pendientes.push({ id, ruta:dir, origen, motivo });
      }
      if (/^@napi-rs\/canvas-linux-arm64-gnu@1\.2\.1$/.test(comun))
        escribir(referencias.skia.origen,originales[referencias.skia.texto]);
      for (const x of archivos) {
        fs.writeSync(textos, `\n--- ${p.name}@${p.version} / ${x.name} ---\n`);
        fs.writeSync(textos, fs.readFileSync(path.join(dir,x.name)));
      }
    }
  }
  for (const x of entradas) {
    const ruta = path.join(dir,x.name);
    if (x.isDirectory()) visitar(ruta);
    else if (x.isFile() && (/\.(?:node|so(?:\.\d+)*)$/.test(x.name) || /\/@esbuild\/[^/]+\/bin\/esbuild$/.test(ruta))) {
      const padre = paquetes.findLast(p => ruta.startsWith(p.ruta + '/'));
      const repo = Object.entries(fuentes).find(([prefijo]) => padre?.nombre.startsWith(prefijo))?.[1];
      nativos.push({ ruta, repositorio: repo, paquete: padre?.nombre, version: padre?.version, licencia: padre?.licencia,
        fuente: padre && `https://registry.npmjs.org/${padre.nombre}/${padre.version}` });
    }
  }
}
if (fs.existsSync('node_modules')) visitar('node_modules');
fs.closeSync(textos);
if (pendientes.length) throw new Error('Avisos incompletos: ' + JSON.stringify(pendientes,null,2));
fs.writeFileSync('avisos/nativos.json', JSON.stringify(nativos,null,2));
fs.copyFileSync('/usr/local/LICENSE','avisos/Node-LICENSE.txt');
fs.copyFileSync('/usr/share/doc/ffmpeg/copyright','avisos/FFmpeg-copyright.txt');
fs.writeFileSync('avisos/npm.json', JSON.stringify(paquetes,null,2));
fs.writeFileSync('avisos/debian.tsv', run('dpkg-query','-W','-f=${Package}\t${Version}\t${source:Package}\t${source:Version}\t/usr/share/doc/${Package}/copyright\n'));
const debian = fs.readFileSync('avisos/debian.tsv','utf8').trim().split('\n').map(linea => {
  const [paquete,version,origen,revision,aviso] = linea.split('\t');
  return { paquete,version,origen,revision,aviso,fuente: `https://snapshot.debian.org/package/${origen}/${encodeURIComponent(revision)}/` };
});
fs.writeFileSync('avisos/debian.json', JSON.stringify(debian,null,2));
fs.writeFileSync('avisos/runtime.txt', `Node ${process.version}\nhttps://nodejs.org/dist/${process.version}/node-${process.version}.tar.xz\n${run('ffmpeg','-version')}\n${run('ffmpeg','-L')}`);
