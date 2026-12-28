import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import {defineConfig, type Plugin} from 'vite';


// Emit dist/precache-manifest.json listing every built JS/CSS/asset
// file so the service worker can precache ALL lazy view chunks at
// install time. Without this, a view never opened while online
// cannot load offline (its hashed chunk was never cached).
function precacheManifestPlugin(): Plugin {
  return {
    name: 'yearinvo-precache-manifest',
    generateBundle(_options, bundle) {
      const files = Object.keys(bundle)
        .filter((f) => /\.(?:js|css|woff2?|ttf|png|jpg|jpeg|svg|webp)$/.test(f))
        .sort();
      this.emitFile({
        type: 'asset',
        fileName: 'precache-manifest.json',
        source: JSON.stringify({ files }),
      });
    },
  };
}

export default defineConfig(() => {
  return {
    plugins: [react(), tailwindcss(), precacheManifestPlugin()],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    build: {
      chunkSizeWarningLimit: 900,
      rollupOptions: {
        output: {
          // Split heavy, rarely-changing vendors out of the app chunk so
          // low-end Android only downloads/parses what a view needs and
          // vendor code stays cached across app deploys. Heavy view-only libs
          // (jspdf/html2canvas/recharts/html5-qrcode/xlsx) are deliberately
          // NOT manual chunks: Rollup keeps them in lazy view chunks, while
          // a manual chunk would be modulepreloaded with the entry.
          manualChunks(id: string) {
            if (!id.includes('node_modules')) return undefined;
            if (/[\\/]node_modules[\\/](react|react-dom|scheduler)[\\/]/.test(id)) return 'vendor-react';
            if (id.includes('@supabase')) return 'vendor-supabase';
            if (id.includes('motion') || id.includes('framer-motion')) return 'vendor-motion';
            if (id.includes('lucide-react')) return 'vendor-icons';
            return undefined;
          },
        },
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
