import process from 'node:process'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      '/api': 'http://localhost:9753',
      '/actuator': 'http://localhost:9753'
    }
  },
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.js'],
    css: true,
    reporters: [
      'default',
      // Vitest adds this one by itself only when no reporters are set
      ...(process.env.GITHUB_ACTIONS ? ['github-actions'] : []),
      ['vitest-sonar-reporter', {
        outputFile: 'coverage/sonar-tests.xml',
        silent: true,
        // Sonar reads paths from the repository root
        onWritePath: path => `client/${path}`
      }]
    ],
    coverage: {
      provider: 'v8',
      // Sonar reads lcov, with paths from the repository root too
      reporter: ['text', 'html', 'json-summary', 'json', ['lcovonly', { projectRoot: '..' }]],
      exclude: [
        'node_modules/',
        'src/test/',
        'src/main.jsx',
        'dist/',
        '*.config.js'
      ],
      thresholds: {
        lines: 70,
        branches: 80,
        functions: 80,
        statements: 80
      }
    }
  }
})
