import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig(({ mode }) => {
  const pages = mode === 'pages'
  const base = pages ? '/AgariSnap/' : '/'
  return {
    base,
    build: { outDir: pages ? 'dist-pages' : 'dist' },
    plugins: [
      vue(),
      VitePWA({
        registerType: 'prompt',
        injectRegister: 'script',
        scope: base,
        manifest: {
          name: '一拍即和 · AgariSnap',
          short_name: '一拍即和',
          lang: 'zh-CN',
          start_url: base,
          scope: base,
          display: 'standalone',
          theme_color: '#f8f6ef',
          background_color: '#f8f6ef',
          icons: [192, 512].map((size) => ({
            src: base + 'icon-' + size + '.png',
            type: 'image/png',
            sizes: size + 'x' + size,
          })),
        },
        workbox: {
          clientsClaim: true,
          skipWaiting: false,
          globPatterns: ['**/*.{html,js,css,svg,png,webmanifest}'],
          // Never replace Access login redirects or API responses with the cached app.
          navigateFallback: base + 'index.html',
          navigateFallbackAllowlist: [new RegExp('^' + base + '(?:\\?.*)?$')],
        },
      }),
    ],
    server: {
      host: '127.0.0.1',
      port: 5173,
      strictPort: true,
      proxy: { '/api': 'http://127.0.0.1:8000' },
    },
  }
})
