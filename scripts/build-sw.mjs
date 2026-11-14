/* Après « vite build » : écrit dist/sw.js avec la liste des fichiers et une version = empreinte du contenu. */
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

const dist = 'dist';
const files = [];
const walk = (d) => {
  for (const n of readdirSync(d)) {
    const p = join(d, n);
    if (statSync(p).isDirectory()) walk(p);
    else if (n !== 'sw.js') files.push(relative(dist, p).split(sep).join('/'));
  }
};
walk(dist);
files.sort();
const h = createHash('sha256');
for (const f of files) h.update(f).update(readFileSync(join(dist, f)));
const version = 'trace-' + h.digest('hex').slice(0, 12);
const precache = ['./', ...files];
const sw = readFileSync('sw-template.js', 'utf8')
  .replace('@@VERSION@@', version)
  .replace('@@PRECACHE@@', JSON.stringify(precache));
writeFileSync(join(dist, 'sw.js'), sw);
writeFileSync(join(dist, 'version.txt'), version + '\n');
console.log('sw', version, files.length, 'fichiers');
