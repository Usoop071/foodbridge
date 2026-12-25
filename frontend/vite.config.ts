import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

const apiProxy = {
  '/api': {
    target: process.env.VITE_API_PROXY_TARGET || 'http://127.0.0.1:8000',
    changeOrigin: true,
    configure: (proxy: any) => {
      // Allow the static GitHub Pages build to call the API through the preview tunnel.
      // The backend sees an allowed local origin; the real browser origin is echoed back.
      proxy.on('proxyReq', (proxyReq: any, req: any) => {
        if (req.headers.origin) proxyReq.setHeader('origin', 'http://localhost:4173')
      })
      proxy.on('proxyRes', (proxyRes: any, req: any) => {
        const origin = req.headers.origin
        if (origin) {
          proxyRes.headers['access-control-allow-origin'] = origin
          proxyRes.headers['vary'] = 'Origin'
        }
      })
    },
  },
}

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    host: true,
    allowedHosts: true,
    proxy: apiProxy,
  },
  preview: {
    port: 4173,
    host: true,
    allowedHosts: true,
    cors: { origin: ['https://usoop071.github.io', 'http://localhost:4173', 'http://127.0.0.1:4173'] },
    proxy: apiProxy,
  },
})
