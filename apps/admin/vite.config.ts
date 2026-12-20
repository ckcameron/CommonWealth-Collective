import { defineConfig } from 'vite'
export default defineConfig({
  base: '/',
  // The Cognito browser SDK includes transitive Node-style global references.
  define: { global: 'globalThis' },
  build: { outDir: 'dist', emptyOutDir: true },
})
