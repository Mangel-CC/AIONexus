import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

for (const license of [undefined,'LicenseRef-Sin-Revisar','MIT OR desconocida']) {
  test(`rechaza un paquete nuevo con licencia ${license ?? 'ausente'} aun con LICENSE`, t => {
    const cwd = mkdtempSync(join(tmpdir(),'avisos-'));
    t.after(() => rmSync(cwd,{recursive:true,force:true}));
    const dir = join(cwd,'node_modules','prueba');
    mkdirSync(dir,{recursive:true});
    writeFileSync(join(dir,'package.json'),JSON.stringify({name:'prueba',version:'1',license}));
    writeFileSync(join(dir,'LICENSE'),'prueba');
    const r = spawnSync(process.execPath,[fileURLToPath(new URL('./avisos.mjs',import.meta.url))],{cwd,encoding:'utf8'});
    assert.notEqual(r.status,0);
    assert.match(r.stderr,/Licencia no revisada: prueba@1/);
  });
}
