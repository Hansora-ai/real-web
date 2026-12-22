// Builds public/vendor/hansora-3d-viewer.js (the Hansora Photo to 3D model preview) from scripts/viewer-3d/entry.js.
// three.js is not a site dependency; give the folder of an unpacked three package:
//   npm pack three@0.188.0 && tar xzf three-0.188.0.tgz && node scripts/viewer-3d/build.mjs ./package
import { build } from 'esbuild';
import path from 'node:path';
import fs from 'node:fs';

const three = path.resolve(process.argv[2] || 'node_modules/three');
if (!fs.existsSync(path.join(three, 'build/three.module.js'))) throw new Error(`three.js not found in ${three}`);
const version = JSON.parse(fs.readFileSync(path.join(three, 'package.json'), 'utf8')).version;
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..');

await build({
  entryPoints: [path.join(root, 'scripts/viewer-3d/entry.js')],
  outfile: path.join(root, 'public/vendor/hansora-3d-viewer.js'),
  bundle: true, minify: true, format: 'iife', target: ['es2020'], legalComments: 'none',
  banner: { js: `/* Hansora 3D viewer · three.js ${version} (MIT, https://threejs.org) · built by scripts/viewer-3d/build.mjs */` },
  plugins: [{
    name: 'three',
    setup(b) {
      b.onResolve({ filter: /^three$/ }, () => ({ path: path.join(three, 'build/three.module.js') }));
      b.onResolve({ filter: /^three\/addons\// }, (args) => ({ path: path.join(three, 'examples/jsm', args.path.slice('three/addons/'.length)) }));
    },
  }],
});
console.log(`built public/vendor/hansora-3d-viewer.js with three.js ${version}`);
