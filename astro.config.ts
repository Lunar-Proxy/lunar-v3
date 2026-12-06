import { defineConfig } from 'astro/config';
import node from '@astrojs/node';
import tailwindcss from '@tailwindcss/vite';
import path from 'path';
import { scramjetPath } from '@mercuryworkshop/scramjet/path';
import { createRequire } from 'module';
import { execSync } from 'child_process';
import playformCompress from '@playform/compress';
import { viteStaticCopy } from 'vite-plugin-static-copy';
import { chunkFileNames } from './server/plugins/chunk';
import { getBuildManifest, lunarBuildManifest } from './server/plugins/buildConfig';
import { wispServer } from './server/plugins/wisp';
import { normalizePath } from 'vite';
import { findProvider } from './server/index/cloud';
import {
  exposeScramjetController,
  normalizeScramjetMarkers,
} from './server/plugins/scramjetMarkers';
import { stripShellTemplatePlugin } from './server/plugins/stripShellTemplate';

const require = createRequire(import.meta.url);
const controllerExternalPath = require.resolve('@mercuryworkshop/scramjet-controller');
const controllerPath = path.dirname(controllerExternalPath);
const version = require('./package.json').version;
const buildManifest = getBuildManifest();
const engineDest = buildManifest.engineDir.replace(/\/$/, '').replace(/^\//, '');

let commitHash = '';
try {
  commitHash = execSync('git rev-parse --short HEAD').toString().trim();
} catch {}

const deployment = process.env.STATIC_BUILD
  ? 'Static Build'
  : findProvider(0)
    ? 'Self Hosting'
    : 'BYOD';
const viteConfig = {
  server: {
    allowedHosts: true,
    proxy: {
      '/night-auth': `http://127.0.0.1:${Number(process.env.PORT) || 8080}`,
    },
  },
  build: {
    minify: 'terser',
    sourcemap: false,
    terserOptions: {
      compress: {
        drop_debugger: true,
        passes: 2,
        drop_console: false,
        pure_funcs: [
          'console.log',
          'console.info',
          'console.debug',
          'console.trace',
          'console.dir',
          'console.dirxml',
          'console.table',
          'console.group',
          'console.groupCollapsed',
          'console.groupEnd',
          'console.count',
          'console.countReset',
          'console.time',
          'console.timeEnd',
          'console.timeLog',
          'console.profile',
          'console.profileEnd',
          'console.clear',
        ],
      },
      mangle: {
        toplevel: true,
      },
      format: {
        comments: false,
      },
    },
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
            return 'runtime';
          }
          if (normalizedId.includes('node_modules/@mercuryworkshop/libcurl-transport')) {
            return 'client';
          }
          if (normalizedId.includes('src/utils/proxy/codec')) {
            return 'codec';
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
    __LUNAR_WISP_PATH__: JSON.stringify(buildManifest.wispPaths[0]),
    __LUNAR_FRAME__: JSON.stringify(buildManifest.frame),
    __LUNAR_FRAME_ENABLED__: JSON.stringify(buildManifest.frameEnabled),
  },
  plugins: [
    stripShellTemplatePlugin(),
    tailwindcss(),
    viteStaticCopy({
      targets: [
        {
          src: normalizePath(path.join(scramjetPath, 'scramjet.wasm')),
          dest: engineDest,
          rename: { name: path.basename(buildManifest.engine.wasm), stripBase: true },
        },
        {
          src: normalizePath(path.join(scramjetPath, 'scramjet.js')),
          dest: engineDest,
          rename: { name: path.basename(buildManifest.engine.core), stripBase: true },
          transform: normalizeScramjetMarkers,
        },
        {
          src: normalizePath(path.join(controllerPath, 'controller.api.js')),
          dest: engineDest,
          rename: { name: path.basename(buildManifest.engine.controller), stripBase: true },
          transform: content => exposeScramjetController(normalizeScramjetMarkers(content)),
        },
        {
          src: normalizePath(path.join(controllerPath, 'controller.sw.js')),
          dest: engineDest,
          rename: { name: path.basename(buildManifest.engine.controllerSw), stripBase: true },
          transform: content => exposeScramjetController(normalizeScramjetMarkers(content)),
        },
        {
          src: normalizePath(path.join(controllerPath, 'controller.inject.js')),
          dest: engineDest,
          rename: { name: path.basename(buildManifest.engine.inject), stripBase: true },
          transform: exposeScramjetController,
        },
      ],
    }),
    wispServer(),
    chunkFileNames(),
    lunarBuildManifest(),
  ],
};

export default defineConfig({
  output: 'server',
  fetchFile: null,
  adapter: node({ mode: 'middleware' }),
  devToolbar: {
    enabled: false,
  },
  prefetch: {
    defaultStrategy: 'hover',
  },
  integrations: [
    playformCompress({
      CSS: true,
      // Vite already runs Terser for every client chunk; a second Terser pass
      // adds build time for only a few kilobytes of extra compression.
      JavaScript: false,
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
