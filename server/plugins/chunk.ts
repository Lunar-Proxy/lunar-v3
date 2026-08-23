const normalize = (value?: string) => (value ? value.replace(/\\/g, '/').replace(/\/+$/, '') : '');
const isClientOutputDir = (dir?: string) => {
  const n = normalize(dir);
  return n === 'dist/client' || n.endsWith('/dist/client');
};
const isServerOutputDir = (dir?: string) => {
  const n = normalize(dir);
  return n === 'dist/server' || n.endsWith('/dist/server');
};

const CHUNK_DIR = 'assets';

const applyOutput = (output: any, type: 'client' | 'server') => {
  if (type === 'client') {
    output.entryFileNames = `${CHUNK_DIR}/[hash:8].js`;
    output.chunkFileNames = `${CHUNK_DIR}/[hash:8].js`;
    output.assetFileNames = `${CHUNK_DIR}/[hash:8][extname]`;
    return;
  }
  output.entryFileNames = 'entry.mjs';
  output.chunkFileNames = `${CHUNK_DIR}/[hash:8].mjs`;
};

// some reason astro doesnt let me overwrite this easy, so yeah :/
export function chunkFileNames(): any {
  return {
    name: 'force-chunk-names',
    enforce: 'post',
    apply: 'build',
    configResolved(config: any) {
      const outDir = config?.build?.outDir;
      const isServerBuild = isServerOutputDir(outDir);
      const isClientBuild = isClientOutputDir(outDir);
      if (!isServerBuild && !isClientBuild) return;
      if (!config.build) config.build = {};
      if (!config.build.rollupOptions) config.build.rollupOptions = {};
      if (!config.build.rollupOptions.output) config.build.rollupOptions.output = {};
      const output = config.build.rollupOptions.output;
      if (Array.isArray(output)) {
        output.forEach(item => applyOutput(item, isServerBuild ? 'server' : 'client'));
      } else {
        applyOutput(output, isServerBuild ? 'server' : 'client');
      }
    },
  };
}

export function clientChunksDir(): any {
  let isClient = false;
  return {
    name: 'client-chunks-dir',
    enforce: 'post',
    apply: 'build',
    configResolved(config: any) {
      isClient = isClientOutputDir(config?.build?.outDir);
    },
    outputOptions(options: any) {
      if (!isClient) return undefined;
      const toChunks =
        (fn: any) =>
        async (...args: any[]) => {
          const name = typeof fn === 'function' ? await fn(...args) : fn;
          const base = String(name).split('/').pop();
          return `${CHUNK_DIR}/${base}`;
        };
      return {
        ...options,
        entryFileNames: toChunks(options.entryFileNames),
        chunkFileNames: toChunks(options.chunkFileNames),
        assetFileNames: toChunks(options.assetFileNames),
      };
    },
  };
}
