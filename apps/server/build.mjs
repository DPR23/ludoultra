import { rmSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = dirname(fileURLToPath(import.meta.url));
rmSync(resolve(root, 'dist'), { recursive: true, force: true });

/**
 * One file with our own code (workspace packages are TypeScript and have to be compiled); npm packages stay in
 * node_modules. PGlite needs that: it loads its .wasm and .data files relative to its own module.
 */
const result = await build({
  entryPoints: [resolve(root, 'src/main.ts')],
  outfile: resolve(root, 'dist/main.js'),
  bundle: true, platform: 'node', target: 'node22', format: 'esm', sourcemap: true, metafile: true, logLevel: 'warning',
  plugins: [{
    name: 'npm-packages-external',
    setup(b) {
      b.onResolve({ filter: /^[^./]/ }, (args) => (args.path.startsWith('@ludo/') || args.kind === 'entry-point' ? undefined : { external: true }));
    },
  }],
});
const [size] = Object.entries(result.metafile.outputs).filter(([f]) => f.endsWith('.js')).map(([, o]) => o.bytes);
console.log(`apps/server/dist/main.js  ${(size / 1024).toFixed(1)} kB`);
