import { svelte } from '@sveltejs/vite-plugin-svelte'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [svelte()],
  // About four years of browsers, including the web engines inside older tablets.
  build: { target: ['chrome105', 'safari15.4', 'firefox110'] },
  server: { port: 5173, strictPort: true, proxy: Object.fromEntries(['/api', '/run', '/lib'].map((p) => [p, 'http://127.0.0.1:8787'])) },
})
