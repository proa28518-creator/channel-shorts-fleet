// Render chosen frames of a film as PNGs, bundling once.
//   node scripts/stills.mjs 0 60 120 --id Mill [--quality 0] [--scale 1] [--out out/stills] [--nocaps]
//   node scripts/stills.mjs --count 16 --id Mill [--quality 0] [--scale 1] [--out out/stills]
import fs from 'node:fs';
import path from 'node:path';
import { bundle } from '@remotion/bundler';
import { renderStill, selectComposition } from '@remotion/renderer';

const args = process.argv.slice(2);
const opt = (name, d) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : d;
};
let frames = args
  .filter((a, i) => !a.startsWith('--') && !(args[i - 1] || '').startsWith('--'))
  .map(Number)
  .filter((n) => Number.isFinite(n));
const id = opt('--id', null);
const autoCount = Number(opt('--count', 0));
if (!id || (!frames.length && autoCount <= 0)) {
  console.error('Usage: node scripts/stills.mjs <frame...> | --count <N> --id <composition id>');
  process.exit(2);
}
try {
  const inputProps = {
    film: id,
    quality: Number(opt('--quality', 0)),
    scale: Number(opt('--scale', 1)),
    captions: !args.includes('--nocaps'),
    audio: false,
  };
  const outDir = path.resolve(opt('--out', 'out/stills'));
  fs.mkdirSync(outDir, { recursive: true });
  const glMode = process.env.GL || (process.platform === 'linux' ? 'swangle' : 'angle');
  const chromiumOptions = { gl: glMode };
  const serveUrl = await bundle({ entryPoint: path.resolve('src/index.ts'), publicDir: path.resolve('public') });
  const composition = await selectComposition({ serveUrl, id, inputProps, chromiumOptions });

  if (!frames.length && autoCount > 0) {
    const maxF = Math.max(0, composition.durationInFrames - 1);
    const n = Math.min(autoCount, maxF + 1);
    frames = Array.from({ length: n }, (_, k) =>
      n === 1 ? 0 : Math.round((k * maxF) / (n - 1))
    );
  }

  const t0 = Date.now();
  for (const f of frames) {
    const clamped = Math.max(0, Math.min(composition.durationInFrames - 1, f));
    const output = path.join(outDir, `f${String(clamped).padStart(4, '0')}.png`);
    await renderStill({
      serveUrl,
      composition,
      frame: clamped,
      output,
      overwrite: true,
      inputProps,
      chromiumOptions,
      timeoutInMilliseconds: 120000,
    });
    process.stdout.write(`${clamped} `);
  }
  console.log(`\ndone in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
} catch (err) {
  console.error(`\nSTILLS FAILED: ${err?.stack || err}`);
  process.exit(1);
}
