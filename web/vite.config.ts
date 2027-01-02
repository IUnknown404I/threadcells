/// <reference types="vitest" />
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  define: {
    __THREADCELLS_REVISION__: JSON.stringify(process.env.THREADCELLS_SOURCE_REVISION || 'source'),
    __THREADCELLS_VERSION__: JSON.stringify(process.env.npm_package_version || '1.2.2-beta'),
  },
  build: {
    outDir: '../src/cli_agent_orchestrator/web_ui',
    emptyOutDir: true,
    // Keep the framework cacheable across changes to dashboards and translations.
    rollupOptions: {
      output: { manualChunks: { react: ['react', 'react-dom'] } },
    },
  },
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: './src/test/setup.ts',
  },
  server: {
    host: 'localhost',
    port: 5173,
    proxy: {
      // Preserve the browser host for same-origin writes and terminal sockets.
      // Keep /settings and its subpages in the SPA. Only the settings API is proxied.
      '^/(?:ui|api|usage|delegation-results|sessions|health|agents|flows|projects|settings/(?:branding|agent-dirs|orchestration-capacity))(?:[/?]|$)': {
        target: process.env.CAO_API_URL || 'http://127.0.0.1:9889',
        changeOrigin: false,
      },
      '/terminals': { target: process.env.CAO_API_URL || 'http://127.0.0.1:9889', changeOrigin: false, ws: true },
    },
  },
})
