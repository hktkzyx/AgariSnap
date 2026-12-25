import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  plugins: [
    vue(),
    VitePWA({
      registerType: 'prompt',
      injectRegister: 'script',
      manifest: {
        name: '一拍即和 · AgariSnap',
        short_name: '一拍即和',
        lang: 'zh-CN',
        start_url: '/',
        display: 'standalone',
        theme_color: '#f8f6ef',
        background_color: '#f8f6ef',
        icons: [192, 512].map((size) => ({
          src: '/icon-' + size + '.png',
          type: 'image/png',
          sizes: size + 'x' + size,
        })),
      },
      workbox: {
        clientsClaim: true,
        skipWaiting: false,
        globPatterns: ['**/*.{html,js,css,svg,png,webmanifest}'],
        // Never replace Access login redirects or API responses with the cached app.
        navigateFallbackAllowlist: [/^\/(?:\?.*)?$/],
      },
    }),
  ],
  server: {
    host: '127.0.0.1',
    port: 5173,
    strictPort: true,
    proxy: { '/api': 'http://127.0.0.1:8000' },
  },
})
