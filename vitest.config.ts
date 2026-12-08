import { defineConfig } from 'vitest/config'

// PWA ve Tailwind eklentileri testlerde gerekmez; vite.config.ts yerine bu kullanılır.
export default defineConfig({
  test: {
    include: ['src/**/*.test.ts'],
    environment: 'node',
  },
})
