import { resolve } from 'node:path'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  resolve: { alias: { '@': resolve(__dirname, 'src') } },
  plugins: [react()],
  build: {
    rollupOptions: {
      input: { index: resolve(__dirname, 'index.html'), stage: resolve(__dirname, 'stage.html') }
    }
  },
  worker: { format: 'es' }
})
