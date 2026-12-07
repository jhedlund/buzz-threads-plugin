// From `buzzodz plugin init`: one self-contained ES module, classic JSX, no
// runtime imports (React and every capability come from the injected ctx).
import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';
import manifest from './manifest.json';

export default defineConfig({
  publicDir: false,
  oxc: { jsx: { runtime: 'classic' } },
  build: {
    lib: { entry: 'src/index.tsx', formats: ['es'], fileName: () => 'plugin.js' },
    rolldownOptions: { output: { codeSplitting: false } },
  },
  plugins: [{
    name: 'page-contract',
    enforce: 'pre',
    resolveId(id) {
      if (/^react(?:-dom)?(?:\/|$)/.test(id) || id === '@buzz/author' || id === '@deepseek-ai/cordis' || id.startsWith('@deepseek-ai/cordis/')) {
        throw new Error('Host capabilities are supplied by Buzz; use type-only imports');
      }
    },
    generateBundle(_options, bundle) {
      const outputs = Object.values(bundle);
      const page = outputs[0];
      if (outputs.length !== 1 || page?.type !== 'chunk' || page.imports.length) {
        throw new Error('Page API v1 requires one self-contained JS module, without separate assets');
      }
      if (!page.exports.includes('apply')) throw new Error('Export apply(ctx)');
      this.emitFile({ type: 'asset', fileName: 'manifest.json', source: JSON.stringify(manifest, null, 2) });
      // Settings → Plugins shows an icon.png beside the manifest.
      this.emitFile({ type: 'asset', fileName: 'icon.png', source: readFileSync('icon.png') });
      // dist/ mirrors the `release` branch the community directory lists, so emit the
      // listing metadata and only the screenshots it references (resolved against that
      // commit). Keeping it to the referenced files means any change to the public bundle
      // shows up in the listing diff, and a stray PNG in docs/ never ships silently.
      const listing = readFileSync('buzz-listing.yaml', 'utf8');
      this.emitFile({ type: 'asset', fileName: 'buzz-listing.yaml', source: listing });
      const referenced = new Set([...listing.matchAll(/^\s*-?\s*src:\s*["']?(docs\/[^\s"']+)/gm)].map((m) => m[1]));
      for (const path of referenced) this.emitFile({ type: 'asset', fileName: path, source: readFileSync(path) });
    },
  }],
});
