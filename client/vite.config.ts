import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    port: 3000, // Порт для клиентского сервера разработки
    proxy: {
      // Перенаправление API-запросов на бэкенд
      '/api': {
        target: 'http://localhost:5000',
        changeOrigin: true,
      },
      // Перенаправление WebSocket-соединений
      '/socket.io': {
        target: 'ws://localhost:5000',
        ws: true,
      },
    },
  },
})