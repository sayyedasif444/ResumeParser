import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  base: '/ResumeParser/',   // 👈 important for sub-path deployment
  plugins: [react()],
  server: {
    host: true, // Allow external connections
    allowedHosts: 'all', // Allow all hosts
    port: 5174
  },
  build: {
    outDir: 'dist',
    assetsDir: 'assets',
    sourcemap: false,
    minify: 'esbuild',
    rollupOptions: {
      output: {
        manualChunks: {
          vendor: ['react', 'react-dom'],
          mui: ['@mui/material', '@mui/icons-material', '@emotion/react', '@emotion/styled']
        }
      }
    }
  },
  preview: {
    port: 5174,
    host: true
  }
})
