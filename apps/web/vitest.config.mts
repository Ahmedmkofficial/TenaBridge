import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  // Vite 8 Oxc follows symlinks literally for @tenabridge/config's relative `extends`.
  // Pass an explicit compilerOptions block for Vitest transforms while `tsc --noEmit`
  // validates against `apps/web/tsconfig.json`.
  oxc: {
    jsx: {
      runtime: 'automatic',
    },
    ...({
      tsconfig: {
        compilerOptions: {
          jsx: 'react-jsx',
          target: 'es2022',
        },
      },
    } as Record<string, unknown>),
  },
  test: {
    environment: 'jsdom',
    include: ['test/**/*.test.{ts,tsx}'],
    setupFiles: ['./test/setup.ts'],
  },
});
