import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig, type Plugin} from 'vite';

/**
 * Versão pública do SIREDE: gera /versao.json a partir da fonte
 * única src/versao.json, para quem está numa versão antiga conferir
 * qual é a nova e ver o card Atualizar/Mais tarde. O número não se
 * repete em nenhum outro lugar.
 */
function versaoPublica(): Plugin {
  const lerVersao = () => {
    const arquivo = path.resolve(__dirname, 'src/versao.json');
    const dados = JSON.parse(fs.readFileSync(arquivo, 'utf8')) as {versao?: string};
    return JSON.stringify({versao: dados.versao || 'v0.0'});
  };
  return {
    name: 'sirede-versao-publica',
    generateBundle() {
      this.emitFile({type: 'asset', fileName: 'versao.json', source: lerVersao()});
    },
    configureServer(server) {
      server.middlewares.use('/versao.json', (_req, res) => {
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
        res.end(lerVersao());
      });
    },
  };
}

export default defineConfig(() => {
  return {
    plugins: [react(), tailwindcss(), versaoPublica()],
    define: {
      'process.env.GOOGLE_MAPS_PLATFORM_KEY': JSON.stringify(process.env.GOOGLE_MAPS_PLATFORM_KEY || ''),
    },
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modifyâfile watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
