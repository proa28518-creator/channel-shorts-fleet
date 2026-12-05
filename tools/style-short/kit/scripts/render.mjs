// Render a film to out/<film>/<name>.mp4 (picture only; scripts/mix.py or workflow muxes the sound).
//   node scripts/render.mjs --id Mill --name draft1 [--film mill] [--quality 1] [--scale 1] [--from 0 --to 300] [--nocaps] [--probe]
// Supports Linux CPU runners via GL=swangle (default when GL env is unset on Linux).
import fs from 'node:fs';
import path from 'node:path';
import { bundle } from '@remotion/bundler';
import { renderMedia, selectComposition } from '@remotion/renderer';

const args = process.argv.slice(2);
const opt = (name, d) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : d;
};
const id = opt('--id', null);
if (!id) {
  console.error('Say which film: --id <composition id>, as in src/films/<name>/index.ts (the worked example is Mill).');
  process.exit(2);
}
try {
  const inputProps = {
    film: id,
    quality: Number(opt('--quality', 1)),
    scale: Number(opt('--scale', 1)),
    captions: !args.includes('--nocaps'),
    audio: false,
  };
  const glMode = process.env.GL || (process.platform === 'linux' ? 'swangle' : 'angle');
  const chromiumOptions = { gl: glMode };
  const serveUrl = await bundle({ entryPoint: path.resolve('src/index.ts'), publicDir: path.resolve('public') });
  const composition = await selectComposition({ serveUrl, id, inputProps, chromiumOptions });

  if (args.includes('--probe')) {
    console.log(JSON.stringify({
      id: composition.id,
      durationInFrames: composition.durationInFrames,
      fps: composition.fps,
      width: composition.width,
      height: composition.height,
    }));
    process.exit(0);
  }

  const dir = path.resolve('out', opt('--film', id.toLowerCase()));
  fs.mkdirSync(dir, { recursive: true });
  const output = path.join(dir, `${opt('--name', 'draft')}.mp4`);
  const from = opt('--from', null);
  const to = opt('--to', null);
  const t0 = Date.now();
  let last = -1;
  await renderMedia({
    serveUrl,
    composition,
    codec: 'h264',
    crf: 16,
    outputLocation: output,
    inputProps,
    chromiumOptions,
    concurrency: Number(opt('--concurrency', 2)),
    timeoutInMilliseconds: 180000,
    frameRange: from !== null ? [Number(from), Number(to ?? composition.durationInFrames - 1)] : null,
    onProgress: ({ progress }) => {
      const p = Math.floor(progress * 20);
      if (p !== last) {
        last = p;
        process.stdout.write(`${p * 5}% `);
      }
    },
  });
  console.log(`\n${output} in ${((Date.now() - t0) / 1000).toFixed(0)} s`);
} catch (err) {
  console.error(`\nRENDER FAILED: ${err?.stack || err}`);
  process.exit(1);
}
