import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import path from 'path'

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, './src'),
    },
  },
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://localhost:8000',
        changeOrigin: true,
      },
    },
  },
  build: {
    outDir: 'dist',
    sourcemap: true,
    rollupOptions: {
      output: {
        manualChunks: (id) => {
          if (!id.includes('node_modules')) return

          // Specific checks first — they'd otherwise be caught by `react` below
          if (id.includes('@tanstack/react-query')) return 'query'
          if (
            id.includes('react-hook-form') ||
            id.includes('@hookform/resolvers') ||
            id.includes('zod')
          ) {
            return 'forms'
          }
          if (
            id.includes('lucide-react') ||
            id.includes('sonner') ||
            id.includes('recharts')
          ) {
            return 'ui'
          }
          if (
            id.includes('date-fns') ||
            id.includes('clsx') ||
            id.includes('tailwind-merge')
          ) {
            return 'utils'
          }
          if (
            id.includes('react-router') ||
            id.includes('react-dom') ||
            id.includes('react')
          ) {
            return 'vendor'
          }
          return 'vendor'
        },
      },
    },
  },
})