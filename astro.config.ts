import { defineConfig } from 'astro/config';
import node from '@astrojs/node';
import tailwindcss from '@tailwindcss/vite';
import path from 'path';
import { scramjetPath } from '@mercuryworkshop/scramjet/path';
import { createRequire } from 'module';
import { execSync } from 'child_process';
import playformCompress from '@playform/compress';
import { viteStaticCopy } from 'vite-plugin-static-copy';
import { chunkFileNames, clientChunksDir } from './server/plugins/chunk';
import { wispServer } from './server/plugins/wisp';
import { apocalypseProtoObfuscator } from './server/plugins/morph';
import { apocalypseRemotePlugin, apocalypseRuntimeFallback } from './server/plugins/apocalypse';
import { normalizePath } from 'vite';
import { findProvider } from './server/index/cloud';

const require = createRequire(import.meta.url);
const controllerExternalPath = require.resolve('@mercuryworkshop/scramjet-controller');
const controllerPath = path.dirname(controllerExternalPath);
const version = require('./package.json').version;

let commitHash = '';
try {
  commitHash = execSync('git rev-parse --short HEAD').toString().trim();
} catch {}

const deployment = findProvider(0) ? 'Self Hosting' : 'BYOD';
const viteConfig = {
  server: {
    allowedHosts: ['indiana-range-concentration-protecting.trycloudflare.com'],
  },
  build: {
    minify: 'terser',
    sourcemap: false,
    rollupOptions: {
      preserveEntrySignatures: 'strict',
      output: {
        manualChunks(id: string) {
          const normalizedId = normalizePath(id);
          if (normalizedId.includes('node_modules/lucide')) {
            return 'icon';
          }
          // giving it to vendor broke prod, so giving it its own chunk
          if (normalizedId.includes('node_modules/@mercuryworkshop/scramjet')) {
            return 'scramjet';
          }
          if (normalizedId.includes('node_modules/@mercuryworkshop/libcurl-transport')) {
            return 'libcurl';
          }
          // the URL codec is serialized (.toString()) into every proxied page,
          // so it gets its own chunk with a self-contained obfuscation profile
          if (normalizedId.includes('src/utils/codec')) {
            return 'codec';
          }
          if (normalizedId.includes('node_modules')) {
            return 'vendor';
          }
        },
      },
    },
  },
  esbuild: {
    legalComments: 'none',
    treeShaking: true,
  },
  define: {
    VERSION: JSON.stringify(version),
    HASH: JSON.stringify(commitHash),
    DEPLOYMENT: JSON.stringify(deployment),
  },
  terserOptions: {
    compress: {
      drop_console: true,
      drop_debugger: true,
      pure_funcs: [],
      passes: 2,
    },
    mangle: {
      toplevel: true,
    },
    format: {
      comments: false,
    },
  },
  plugins: [
    tailwindcss(),
    viteStaticCopy({
      targets: [
        {
          src: normalizePath(path.join(scramjetPath, 'scramjet.wasm')),
          dest: 'v1/engine',
          rename: { name: 'w.wasm', stripBase: true },
        },
        {
          src: normalizePath(path.join(scramjetPath, 'scramjet.js')),
          dest: 'v1/engine',
          rename: { name: 'core.js', stripBase: true },
        },
        {
          src: normalizePath(path.join(controllerPath, 'controller.api.js')),
          dest: 'v1/engine',
          rename: { name: 'controller.js', stripBase: true },
        },
        {
          src: normalizePath(path.join(controllerPath, 'controller.sw.js')),
          dest: 'v1/engine',
          rename: { name: 'controller.sw.js', stripBase: true },
        },
        {
          src: normalizePath(path.join(controllerPath, 'controller.inject.js')),
          dest: 'v1/engine',
          rename: { name: 'controller.inject.js', stripBase: true },
        },
      ],
    }),
    wispServer(),
    chunkFileNames(),
    ...(process.env.NODE_ENV === 'production'
      ? [
          apocalypseRemotePlugin({
            seed: process.env.BUILD_SEED || commitHash || 'lunar',
            repository: process.env.APOCALYPSE_REPOSITORY,
            revision: process.env.APOCALYPSE_REVISION,
            features: {
              forbiddenStringReplacement: true,
              filenameRandomization: true,
            },
          }),
          apocalypseProtoObfuscator(commitHash || 'lunar'),
        ]
      : []),
    apocalypseRuntimeFallback(),
    clientChunksDir(),
  ],
};

export default defineConfig({
  output: 'server',
  fetchFile: null,
  adapter: node({ mode: 'middleware' }),
  prefetch: {
    defaultStrategy: 'hover',
  },
  integrations: [
    playformCompress({
      CSS: true,
      JavaScript: true,
      JSON: true,
      HTML: {
        'html-minifier-terser': {
          caseSensitive: true,
          collapseBooleanAttributes: true,
          collapseWhitespace: true,
          decodeEntities: true,
          html5: true,
          minifyCSS: true,
          minifyJS: true,
          minifyURLs: true,
          removeAttributeQuotes: true,
          removeComments: true,
          removeEmptyAttributes: true,
          removeOptionalTags: true,
          removeRedundantAttributes: true,
          removeScriptTypeAttributes: true,
          removeStyleLinkTypeAttributes: true,
          sortAttributes: true,
          sortClassName: true,
          useShortDoctype: true,
        },
      },
      SVG: {
        svgo: {
          multipass: true,
          plugins: ['preset-default', 'removeDimensions'],
        },
      },
      Image: false,
    }),
  ],

  vite: viteConfig as any,
});
