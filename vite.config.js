import { defineConfig } from 'vite'

export default defineConfig({
  build: {
    rollupOptions: {
      input: ['index.html', 'terms.html', 'privacy.html'],
    },
  },
})
