import { fileURLToPath, URL } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig, loadEnv } from 'vite'
import vue from '@vitejs/plugin-vue'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  const isProd = mode === 'production'
  if (isProd && !env.VITE_MANIFEST_URL) {
    console.warn('[build] VITE_MANIFEST_URL 为空，线上将回退到同源 assets/manifest.json')
  }
  return {
    base: isProd ? env.VITE_BASE_PATH || '/' : '/',
    publicDir: isProd ? false : 'public',
    plugins: [vue(), tailwindcss()],
    resolve: {
      alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
    },
    worker: { format: 'es' },
    optimizeDeps: { exclude: ['onnxruntime-web'] },
  }
})
