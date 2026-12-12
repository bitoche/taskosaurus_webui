import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5001,
    proxy: {
      '/api': 'http://127.0.0.1:8000',
      '^/calendar/ru/[0-9]{4}$': {
        target: 'https://isdayoff.ru',
        changeOrigin: true,
        rewrite: path => `/api/getdata?year=${path.slice(-4)}&cc=ru`,
      },
    }
  }
})
