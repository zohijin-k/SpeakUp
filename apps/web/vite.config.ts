import { defineConfig } from 'vite';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

export default defineConfig({
  root: '.',
  plugins: [{
    name: 'speakup-navigation',
    // Include the shared navigation in the first HTML response, before modules or authentication.
    transformIndexHtml: {
      order: 'pre',
      handler(html) {
        const navigation = readFileSync(resolve(__dirname, 'src/navigation.html'), 'utf8');
        // Keep the inline active-tab script after the content so it cannot pause parsing between rows.
        return html.replace(/(<body[^>]*>)([\s\S]*?)<\/body>/, (_, tag, content) =>
          tag + '\n' + navigation.replace('<!-- page -->', () => content) + '</body>');
      },
    },
  }],
  build: {
    outDir: '../../services/audio-pipeline/app/static',
    emptyOutDir: true,
    rollupOptions: {
      input: {
        home: resolve(__dirname, 'home.html'),
        profile: resolve(__dirname, 'profile.html'),
        toeic: resolve(__dirname, 'toeic.html'),
        transfer: resolve(__dirname, 'transfer.html'),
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
