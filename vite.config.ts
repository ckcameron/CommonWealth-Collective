import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  server: { proxy: { '/api/': 'http://127.0.0.1:3001' } },
  // Cognito dependencies reference Node's global identifier. Browser builds
  // must resolve it to the standard global object without granting Node APIs.
  define: { global: 'globalThis' },
  plugins: [react()],
})