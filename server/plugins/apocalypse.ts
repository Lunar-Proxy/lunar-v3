import { execFileSync, spawnSync } from 'child_process'
import { mkdtempSync, rmSync, readdirSync, statSync, readFileSync, writeFileSync, existsSync } from 'fs'
import { tmpdir } from 'os'
import { join, extname } from 'path'
import { pathToFileURL } from 'url'
import type { Plugin } from 'vite'
import { build as esbuildBuild } from 'esbuild'

const nativeImport: (specifier: string) => Promise<any> = new Function(
  'specifier',
  'return import(specifier)',
) as any

const REPO_URL = 'https://github.com/Night-N3twork/Apocalypse.git'
const VIRTUAL_RUNTIME_ID = 'virtual:apocalypse-runtime'
const RESOLVED_VIRTUAL_RUNTIME_ID = `\0${VIRTUAL_RUNTIME_ID}`
const RUNTIME_GLOBAL = '__apocalypseRemoteRuntime'

export type RemoteApocalypseConfig = {
  seed: string
  repository?: string
  revision?: string
  features?: Record<string, boolean>
  forbiddenStrings?: string[]
  [key: string]: unknown
}

function log(msg: string) {
  console.log(`[apocalypse-remote] ${redactUrlUserinfo(msg)}`)
}

function warn(msg: string) {
  console.warn(`[apocalypse-remote] WARN: ${redactUrlUserinfo(msg)}`)
}

function redactUrlUserinfo(message: string): string {
  return message.replace(/([a-z][a-z\d+.-]*:\/\/)[^/\s@]+@/gi, '$1***@')
}

function collectFiles(dir: string, out: string[]): void {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry)
    if (statSync(full).isDirectory()) collectFiles(full, out)
    else out.push(full)
  }
}

function tryRun(command: string, args: string[], cwd: string): boolean {
  try {
    execFileSync(command, args, { cwd, stdio: 'pipe', timeout: 120_000 })
    return true
  } catch (e: any) {
    warn(`Command failed: ${command} ${args.join(' ')}\n${e?.stderr?.toString?.() ?? e}`)
    return false
  }
}

type RemoteBuild = {
  pluginEntrypoint: string
  coreEntrypoint: string
  runtimeSource: string
}

type ApocalypseCtx = {
  features: { forbiddenStringReplacement?: boolean }
  replacements?: Record<string, string>
  applyReplacements(source: string): string
  applyReplacementsToBuffer(buf: Uint8Array): Uint8Array
}

function matchCase(original: string, replacement: string): string {
  if (original === original.toUpperCase()) return replacement.toUpperCase()
  if (original === original.toLowerCase()) return replacement.toLowerCase()
  if (original[0] === original[0].toUpperCase())
    return replacement[0].toUpperCase() + replacement.slice(1).toLowerCase()
  return replacement
}

function replaceInBinary(
  buffer: Buffer,
  map: Record<string, string>,
): { out: Buffer; hits: number } {
  let text = buffer.toString('latin1')
  let hits = 0

  for (const term of Object.keys(map).sort((a, b) => b.length - a.length)) {
    const replacement = map[term]
    if (replacement.length !== term.length) {
      warn(`Skipping "${term}" in binary: token "${replacement}" would shift byte offsets.`)
      continue
    }
    const re = new RegExp(term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi')
    text = text.replace(re, m => {
      hits++
      return matchCase(m, replacement)
    })
  }

  return { out: Buffer.from(text, 'latin1'), hits }
}

async function cloneAndBuild(workspace: string, repository = REPO_URL, revision?: string): Promise<RemoteBuild | null> {
  log(`Cloning ${repository} → ${workspace}`)

  if (!tryRun('git', ['clone', '--depth=1', repository, workspace], tmpdir())) {
    warn('git clone failed — skipping remote apocalypse plugin.')
    return null
  }

  if (revision && !tryRun('git', ['fetch', '--depth=1', 'origin', revision], workspace)) {
    warn('git fetch failed — skipping remote apocalypse plugin.')
    return null
  }
  if (revision && !tryRun('git', ['checkout', '--detach', 'FETCH_HEAD'], workspace)) {
    warn('git checkout failed — skipping remote apocalypse plugin.')
    return null
  }

  const hasBun = spawnSync('bun', ['--version'], { stdio: 'pipe' }).status === 0
  const hasPnpm = spawnSync('pnpm', ['--version'], { stdio: 'pipe' }).status === 0

  const [packageManager, installArgs] = hasBun
    ? ['bun', ['install', '--frozen-lockfile', '--ignore-scripts']]
    : hasPnpm
      ? ['pnpm', ['install', '--frozen-lockfile', '--ignore-scripts']]
      : ['npm', ['install', '--ignore-scripts', '--prefer-offline']]

  log(`Installing deps: ${packageManager} ${installArgs.join(' ')}`)
  if (!tryRun(packageManager, installArgs, workspace)) {
    warn('Dependency install failed — skipping remote apocalypse plugin.')
    return null
  }

  const pluginOutfile = join(workspace, '.apocalypse-build', 'apocalypse-plugin.mjs')
  try {
    await esbuildBuild({
      entryPoints: [join(workspace, 'src', 'vite-plugin.ts')],
      outfile: pluginOutfile,
      bundle: true,
      format: 'esm',
      platform: 'node',
      target: 'node18',
      logLevel: 'silent',
      external: ['vite', 'rollup', 'ts-morph'],
    })
  } catch (error) {
    warn(`Plugin bundle failed: ${error}`)
    return null
  }

  const coreOutfile = join(workspace, '.apocalypse-build', 'apocalypse-core.mjs')
  try {
    await esbuildBuild({
      entryPoints: [join(workspace, 'src', 'index.ts')],
      outfile: coreOutfile,
      bundle: true,
      format: 'esm',
      platform: 'node',
      target: 'node18',
      logLevel: 'silent',
      external: ['vite', 'rollup', 'ts-morph'],
    })
  } catch (error) {
    warn(`Core bundle failed: ${error}`)
    return null
  }

  try {
    const runtimeResult = await esbuildBuild({
      entryPoints: [join(workspace, 'src', 'bypass', 'index.ts')],
      bundle: true,
      write: false,
      format: 'iife',
      globalName: RUNTIME_GLOBAL,
      platform: 'browser',
      target: 'es2020',
      logLevel: 'silent',
    })
    const runtimeSource = runtimeResult.outputFiles?.[0]?.text

    if (!runtimeSource) {
      warn('Runtime IIFE build produced no JavaScript output — skipping remote apocalypse plugin.')
      return null
    }

    return {
      pluginEntrypoint: pathToFileURL(pluginOutfile).href,
      coreEntrypoint: pathToFileURL(coreOutfile).href,
      runtimeSource,
    }
  } catch (error) {
    warn(`Runtime IIFE build failed: ${error}`)
    return null
  }
}

export function apocalypseRemotePlugin(cfg: RemoteApocalypseConfig): Plugin {
  let remotePlugin: Plugin | null = null
  let runtimeSource: string | undefined
  let buildCtx: ApocalypseCtx | undefined
  let clientOutDir: string | undefined
  let attempted = false
  let workspace: string | undefined

  function cleanup(): void {
    try {
      if (workspace) rmSync(workspace, { recursive: true, force: true })
    } finally {
      workspace = undefined
      runtimeSource = undefined
    }
  }

  async function loadRemote(): Promise<void> {
    if (attempted) return
    attempted = true
    cleanup()
    workspace = mkdtempSync(join(tmpdir(), 'apocalypse-remote-'))
    try {
      const remoteBuild = await cloneAndBuild(workspace, cfg.repository, cfg.revision)
      if (!remoteBuild) {
        cleanup()
        return
      }

      const mod: any = await nativeImport(remoteBuild.pluginEntrypoint)
      const factory = mod?.apocalypsePlugin

      if (typeof factory !== 'function') {
        warn('Remote module does not export a plugin factory — skipping.')
        cleanup()
        return
      }

      remotePlugin = factory(cfg)
      runtimeSource = remoteBuild.runtimeSource

      try {
        const core: any = await nativeImport(remoteBuild.coreEntrypoint)
        if (typeof core?.createBuildContext === 'function') {
          buildCtx = core.createBuildContext(cfg) as ApocalypseCtx
        }
      } catch (err) {
        warn(`Could not build replacement context for static files: ${err}`)
      }

      log('Remote plugin loaded and active.')
    } catch (err) {
      warn(`Unexpected error loading remote plugin: ${err}`)
      cleanup()
    }
  }

  return {
    name: 'apocalypse-remote',
    enforce: 'post',

    configResolved(config: any) {
      const outDir: string | undefined = config?.build?.outDir
      if (outDir && outDir.replace(/\\/g, '/').replace(/\/+$/, '').endsWith('/dist/client')) {
        clientOutDir = outDir
      }
    },

    async buildStart(...args: any[]) {
      await loadRemote()
      if (remotePlugin?.buildStart) {
        return (remotePlugin.buildStart as Function).call(this, ...args)
      }
    },

    resolveId(...args: any[]) {
      if (args[0] === VIRTUAL_RUNTIME_ID && runtimeSource) return RESOLVED_VIRTUAL_RUNTIME_ID
      if (!remotePlugin?.resolveId) return
      return (remotePlugin.resolveId as Function).call(this, ...args)
    },

    load(...args: any[]) {
      if (args[0] === RESOLVED_VIRTUAL_RUNTIME_ID && runtimeSource) {
        return [
          runtimeSource,
          `export const installAllBypasses = ${RUNTIME_GLOBAL}.installAllBypasses;`,
          `export const installScramjetSurfaceGuards = ${RUNTIME_GLOBAL}.installScramjetSurfaceGuards;`,
        ].join('\n')
      }
      if (!remotePlugin?.load) return
      return (remotePlugin.load as Function).call(this, ...args)
    },

    transform() {
      return
    },

    generateBundle(...args: any[]) {
      if (!remotePlugin?.generateBundle) return
      return (remotePlugin.generateBundle as Function).call(this, ...args)
    },

    closeBundle() {
      if (!buildCtx?.features?.forbiddenStringReplacement || !clientOutDir) return
      const engineDir = join(clientOutDir, 'v1', 'engine')
      const targets: string[] = []
      if (existsSync(engineDir)) collectFiles(engineDir, targets)
      const swPath = join(clientOutDir, 'sw.js')
      if (existsSync(swPath)) targets.push(swPath)

      const replacements = buildCtx.replacements ?? {}
      const terms = Object.keys(replacements)
      if (!terms.length) {
        warn('Build context exposes no replacement map — engine files left untouched.')
        return
      }

      let changed = 0
      for (const file of targets) {
        try {
          if (extname(file) === '.wasm') {
            const buf = readFileSync(file)
            const { out, hits } = replaceInBinary(buf, replacements)
            if (out.length !== buf.length) {
              warn(`Refusing to write ${file}: byte length changed ${buf.length} -> ${out.length}.`)
            } else if (hits) {
              writeFileSync(file, out)
              changed++
              log(`Patched ${hits} forbidden-string occurrence(s) in ${file}.`)
            }
          } else {
            const code = readFileSync(file, 'utf8')
            const out = buildCtx.applyReplacements(code)
            if (out !== code) {
              writeFileSync(file, out, 'utf8')
              changed++
            }
          }
        } catch (err) {
          warn(`Static replacement failed for ${file}: ${err}`)
        }
      }
      if (changed) log(`Applied forbidden-string replacement to ${changed} static file(s).`)

      for (const file of targets) {
        try {
          const haystack = readFileSync(file).toString('latin1').toLowerCase()
          const leftover = terms.filter(t => haystack.includes(t.toLowerCase()))
          if (leftover.length) {
            warn(
              `${file} still contains forbidden term(s) [${[...new Set(leftover)].join(', ')}] ` +
                `after replacement — the engine will desync from the rest of the bundle.`,
            )
          }
        } catch {}
      }
    },

    async buildEnd(...args: any[]) {
      try {
        if (remotePlugin?.buildEnd) {
          return await (remotePlugin.buildEnd as Function).call(this, ...args)
        }
      } finally {
        cleanup()
      }
    },
  }
}

export function apocalypseRuntimeFallback(): Plugin {
  const RESOLVED_FALLBACK_ID = '\0virtual:apocalypse-runtime-fallback'
  return {
    name: 'apocalypse-runtime-fallback',
    enforce: 'post',
    resolveId(id) {
      if (id === VIRTUAL_RUNTIME_ID) return RESOLVED_FALLBACK_ID
    },
    load(id) {
      if (id !== RESOLVED_FALLBACK_ID) return
      return [
        'export const installAllBypasses = () => () => {};',
        'export const installScramjetSurfaceGuards = () => () => {};',
      ].join('\n')
    },
  }
}
