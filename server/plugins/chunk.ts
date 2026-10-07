const normalize = (value?: string) => (value ? value.replace(/\\/g, '/').replace(/\/+$/, '') : '');
const isClientOutputDir = (dir?: string) => normalize(dir).endsWith('/dist/client');
const isServerOutputDir = (dir?: string) => normalize(dir).endsWith('/dist/server');
const applyOutput = (output: any, type: 'client' | 'server') => {
  if (type === 'client') {
    output.entryFileNames = 'chunks/[name]-[hash:8].js';
    output.chunkFileNames = 'chunks/[name]-[hash:8].js';
    output.assetFileNames = 'chunks/[name]-[hash:8][extname]';
    return;
  }
  output.entryFileNames = 'entry.mjs';
  output.chunkFileNames = 'chunks/[name]-[hash:8].mjs';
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
