// Build script: bundles every extension entry point with esbuild and copies static assets into dist/.
// Usage: node scripts/build.mjs [--watch]
import * as esbuild from 'esbuild';
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { generateIcons } from './icons.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dist = join(root, 'dist');
const watch = process.argv.includes('--watch');

/** Every script Chrome loads. Content scripts must be classic scripts, so everything is IIFE. */
const entries = {
  'content': 'src/content/index.ts',
  'main-world': 'src/content/main-world.ts',
  'popup': 'src/popup/popup.tsx',
  'options': 'src/options/options.tsx',
  'dashboard': 'src/dashboard/dashboard.tsx',
  'background': 'src/background/index.ts',
};

async function copyStatic() {
  const pkg = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'));
  const manifest = JSON.parse(await readFile(join(root, 'src/manifest.json'), 'utf8'));
  manifest.version = pkg.version; // single source of truth for the version
  await writeFile(join(dist, 'manifest.json'), JSON.stringify(manifest, null, 2));
  await cp(join(root, 'src/popup/popup.html'), join(dist, 'popup.html'));
  await cp(join(root, 'src/popup/popup.css'), join(dist, 'popup.css'));
  await cp(join(root, 'src/options/options.html'), join(dist, 'options.html'));
  await cp(join(root, 'src/options/options.css'), join(dist, 'options.css'));
  await cp(join(root, 'src/dashboard/dashboard.html'), join(dist, 'dashboard.html'));
  await cp(join(root, 'src/dashboard/dashboard.css'), join(dist, 'dashboard.css'));
  await cp(join(root, 'src/_locales'), join(dist, '_locales'), { recursive: true });
  await generateIcons(join(dist, 'icons'));
}

const options = {
  absWorkingDir: root,
  entryPoints: Object.fromEntries(Object.entries(entries).map(([k, v]) => [k, v])),
  outdir: dist,
  bundle: true,
  format: 'iife',
  target: 'chrome116',
  minify: !watch,
  sourcemap: watch ? 'inline' : false,
  legalComments: 'none',
  define: { 'process.env.NODE_ENV': JSON.stringify(watch ? 'development' : 'production') },
  logLevel: 'info',
};

await rm(dist, { recursive: true, force: true });
await mkdir(dist, { recursive: true });
await copyStatic();

if (watch) {
  const ctx = await esbuild.context({
    ...options,
    plugins: [{ name: 'static', setup(b) { b.onEnd(() => copyStatic().catch(console.error)); } }],
  });
  await ctx.watch();
  console.log('Watching for changes…');
} else {
  await esbuild.build(options);
  console.log('Built extension into dist/');
}
