import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  build: {
    rollupOptions: {
      output: {
        // the libraries in files of their own: they rarely change, so
        // returning visitors keep them cached across redeploys
        manualChunks(id) {
          if (!id.includes('node_modules')) return undefined
          if (/node_modules\/(react|react-dom|scheduler|react-router|react-router-dom)\//.test(id)) return 'react'
          if (id.includes('node_modules/axios')) return 'axios'
          if (id.includes('node_modules/react-icons')) return 'icons'
          return undefined
        },
      },
    },
  },
})
