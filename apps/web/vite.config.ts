import { defineConfig } from 'vite';
import { resolve } from 'node:path';

export default defineConfig({
  root: '.',
  build: {
    outDir: '../../services/audio-pipeline/app/static',
    emptyOutDir: true,
    rollupOptions: {
      input: {
        profile: resolve(__dirname, 'profile.html'),
        toeic: resolve(__dirname, 'toeic.html'),
        english: resolve(__dirname, 'english.html'),
        index: resolve(__dirname, 'index.html'),
        createProject: resolve(__dirname, 'create-project.html'),
        practiceSituation: resolve(__dirname, 'practice-situation.html'),
        focusSelection: resolve(__dirname, 'focus-selection.html'),
        loading: resolve(__dirname, 'loading.html'),
        practice: resolve(__dirname, 'practice.html'),
        report: resolve(__dirname, 'report.html'),
        dashboard: resolve(__dirname, 'dashboard.html'),
      },
    },
  },
  server: {
    port: 5173,
    proxy: Object.fromEntries(['/api', '/session', '/ws', '/analyze', '/transcribe', '/convert/mp4']
      .map(path => [path, {
        target: (globalThis as any).process.env.AUDIO_URL ?? 'http://127.0.0.1:8000',
        ws: path === '/ws',
        changeOrigin: false,
        timeout: 270000,
      }])),
  },
});
