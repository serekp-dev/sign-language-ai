import { defineConfig, loadEnv } from 'vite';
import { fileURLToPath } from 'node:url';

const repositoryRoot = fileURLToPath(new URL('../../', import.meta.url));

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, repositoryRoot, 'DEV_');
  const target = mode === 'calls'
    ? env.DEV_CALL_TARGET || 'http://127.0.0.1:8020'
    : env.DEV_API_TARGET || 'http://127.0.0.1:8000';
  return {
    envDir: repositoryRoot,
    server: {
      host: '127.0.0.1',
      strictPort: true,
      proxy: {
        '/v1': { target, ws: true, changeOrigin: false },
      },
    },
  };
});
