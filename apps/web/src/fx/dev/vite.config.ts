import { mergeConfig } from 'vite';
import base from '../../../vite.config';

/** Dev harness only: `cd apps/web && npx vite --config src/fx/dev/vite.config.ts`, then /src/fx/dev/harness.html. Own port and cache, so it runs beside the app. */
export default mergeConfig(base({ mode: 'development', command: 'serve' }), {
  root: new URL('../../..', import.meta.url).pathname,
  cacheDir: 'node_modules/.vite-fx',
  server: { port: 5183, strictPort: true },
});
