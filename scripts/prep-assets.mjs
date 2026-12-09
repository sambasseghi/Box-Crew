// Keeps only each character's own animations and strips unused data.
// Usage: node scripts/prep-assets.mjs <inDir> <outDir>
import { NodeIO, PropertyType } from '@gltf-transform/core';
import { prune, dedup } from '@gltf-transform/functions';
import fs from 'node:fs';
import path from 'node:path';

const [inDir, outDir] = process.argv.slice(2);
const io = new NodeIO();
const prefixes = { sam: 'Sam_', ben: 'Ben_', dixon: 'Dixon_', praneel: 'Praneel_', devan: 'Devan_' };
fs.mkdirSync(outDir, { recursive: true });
for (const f of fs.readdirSync(inDir)) {
  const src = path.join(inDir, f);
  const base = f.replace(/\.glb$/, '');
  if (f.endsWith('.json')) { fs.copyFileSync(src, path.join(outDir, f)); continue; }
  if (!f.endsWith('.glb')) continue;
  const doc = await io.read(src);
  const pre = prefixes[base];
  if (pre) {
    for (const anim of doc.getRoot().listAnimations()) {
      if (!anim.getName().startsWith(pre)) anim.dispose();
    }
  }
  // Materials are kept apart on purpose. They look identical in the file but the
  // game colours each one by name, so merging them would paint everything one colour.
  await doc.transform(
    dedup({ propertyTypes: [PropertyType.ACCESSOR, PropertyType.MESH, PropertyType.TEXTURE] }),
    prune({ keepLeaves: false }),
  );
  await io.write(path.join(outDir, f), doc);
  const kb = Math.round(fs.statSync(path.join(outDir, f)).size / 1024);
  console.log(f, kb + 'KB', doc.getRoot().listAnimations().length + ' anims');
}
