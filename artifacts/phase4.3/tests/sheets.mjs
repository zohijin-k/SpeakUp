import fs from 'node:fs';
import { createRequire } from 'node:module';
const sharp = createRequire(process.env.PLAYWRIGHT_MODULE)('sharp');
const dir = 'artifacts/phase4.3/' + process.argv[2] + '/';
for (const w of process.argv.slice(3)) {
  const files = fs.readdirSync(dir).filter((n) => n.endsWith('-' + w + '-light.jpg'));
  const width = w > 1000 ? 350 : w > 700 ? 215 : 165,
    cols = w > 1000 ? 3 : w > 700 ? 4 : 6;
  const { height } = await sharp(dir + files[0])
    .resize({ width })
    .metadata();
  const h = Math.ceil((height * width) / w);
  const layers = await Promise.all(
    files.map(async (n, i) => ({
      input: await sharp(dir + n)
        .resize({ width })
        .toBuffer(),
      left: (i % cols) * (width + 4),
      top: Math.floor(i / cols) * (h + 4),
    })),
  );
  await sharp({
    create: {
      width: cols * (width + 4),
      height: Math.ceil(files.length / cols) * (h + 4),
      channels: 3,
      background: '#a1afc6',
    },
  })
    .composite(layers)
    .jpeg({ quality: 91 })
    .toFile('/tmp/su43-' + w + '.jpg');
  console.log(w, files.map((n) => n.split('-')[0]).join(' '));
}
