/*
 * 이미지 변환 도구. image-assets.config.mjs 에 적힌 것만 변환하고
 * src/assets/imageAssets.ts(manifest)를 다시 생성한다.
 *
 *   node scripts/optimize-images.mjs --compare   포맷 비교만 하고 아무것도 쓰지 않는다
 *   node scripts/optimize-images.mjs             변환 + manifest 생성
 *
 * sharp 는 앱 의존성이 아니다. local-only/image-tools 에 따로 설치한다.
 * 앱 package.json 에 넣으면 CI 의 npm ci 두 곳(검사·테스트, 빌드)에 매번 네이티브 바이너리
 * 설치가 따라붙는다. 빌드할 때마다 다시 인코딩하는 도구가 아니라 가끔 손으로 돌리는 도구다.
 *
 *   cd Front/local-only/image-tools && npm install
 */
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync, existsSync, statSync } from 'node:fs';
import { join, dirname, basename } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  assets,
  compareSamples,
  defaults,
  outputDir,
  manifestPath,
  publicAssets,
} from './image-assets.config.mjs';

const ROOT = join(fileURLToPath(new URL('.', import.meta.url)), '..');
const TOOLS = join(ROOT, 'local-only', 'image-tools');

let sharp;
try {
  sharp = createRequire(join(TOOLS, 'package.json'))('sharp');
} catch {
  console.error(
    `sharp 를 찾지 못했다. 먼저 설치한다:\n  cd ${TOOLS} && npm install`,
  );
  process.exit(1);
}

const kb = (n) => `${Math.round(n / 1024)}KB`;
const pct = (from, to) => `${(100 - (to / from) * 100).toFixed(1)}%`;

/** 원본보다 큰 폭은 만들지 않는다. 확대는 파일만 커지고 화질은 그대로다. */
function usableWidths(widths, naturalWidth) {
  if (!widths) return null;
  const kept = widths.filter((w) => w <= naturalWidth);
  return kept.length > 0 ? kept : [naturalWidth];
}

async function encode(input, { width, format, quality, effort }) {
  let pipe = sharp(input);
  if (width) pipe = pipe.resize({ width, withoutEnlargement: true });
  // 알 이미지처럼 투명 여백이 좌표 기준인 자산이 있어 trim 은 절대 걸지 않는다.
  if (format === 'avif') {
    return pipe.avif({ quality, effort: Math.min(effort, 9) }).toBuffer();
  }
  if (format === 'png') {
    // 아이콘처럼 색 수가 적은 그림은 팔레트로 내면 한 자릿수 KB 로 떨어진다.
    return pipe.png({ compressionLevel: 9, palette: true }).toBuffer();
  }
  return pipe.webp({ quality, effort: Math.min(effort, 6) }).toBuffer();
}

async function compare() {
  console.log(
    '\n같은 quality 숫자가 같은 화질이 아니다. 바이트만 보고 정하지 말고 화면도 볼 것.\n',
  );
  console.log(
    `${'자산'.padEnd(34)} ${'원본'.padStart(8)} ${'WebP'.padStart(8)} ${'AVIF'.padStart(8)}  비고`,
  );
  for (const s of compareSamples) {
    const file = join(ROOT, s.src);
    const original = statSync(file).size;
    const webp = await encode(file, {
      width: s.width,
      format: 'webp',
      quality: defaults.quality,
      effort: 6,
    });
    const avif = await encode(file, {
      width: s.width,
      format: 'avif',
      quality: defaults.quality,
      effort: 4,
    });
    console.log(
      `${(basename(s.src) + ` @${s.width}`).padEnd(34)} ${kb(original).padStart(8)} ${kb(webp.length).padStart(8)} ${kb(
        avif.length,
      ).padStart(
        8,
      )}  ${s.note} · WebP ${pct(original, webp.length)} / AVIF ${pct(original, avif.length)}`,
    );
  }
  console.log(
    '\nAVIF 이득이 뚜렷하지 않으면 WebP 한 가지만 낸다. 고르지 않은 후보는 dist 에 넣지 않는다.\n',
  );
}

function manifestSource(entries) {
  const imports = [];
  const bodies = [];

  for (const e of entries) {
    if (e.outputs.length === 1) {
      const name = `${e.id}Src`;
      imports.push(`import ${name} from './optimized/${e.outputs[0].file}';`);
      bodies.push(
        `  ${e.id}: {\n    src: ${name},\n    width: ${e.outputs[0].width},\n    height: ${e.outputs[0].height},\n  },`,
      );
      continue;
    }
    const names = e.outputs.map((o) => `${e.id}${o.width}`);
    e.outputs.forEach((o, i) =>
      imports.push(`import ${names[i]} from './optimized/${o.file}';`),
    );
    const last = e.outputs[e.outputs.length - 1];
    const srcSet = e.outputs
      .map((o, i) => `\${${names[i]}} ${o.width}w`)
      .join(', ');
    bodies.push(
      `  ${e.id}: {\n    src: ${names[names.length - 1]},\n    srcSet: \`${srcSet}\`,\n` +
        `    sizes: ${JSON.stringify(e.sizes)},\n    width: ${last.width},\n    height: ${last.height},\n  },`,
    );
  }

  return `/* 이 파일은 scripts/optimize-images.mjs 가 만든다. 직접 고치지 말 것.
 * 폭·품질·대상은 scripts/image-assets.config.mjs 에서 바꾸고 다시 생성한다.
 *
 * width/height 는 fallback src 의 값이다. 로딩 전후로 상자 크기가 흔들리지 않게
 * 호출부에서 그대로 넘기거나 CSS 로 같은 비율을 잡아 준다.
 */

${imports.join('\n')}

export interface ImageAsset {
  src: string;
  srcSet?: string;
  sizes?: string;
  width: number;
  height: number;
}

export const imageAssets = {
${bodies.join('\n')}
} satisfies Record<string, ImageAsset>;

export type ImageAssetName = keyof typeof imageAssets;
`;
}

async function build() {
  const outAbs = join(ROOT, outputDir);
  mkdirSync(outAbs, { recursive: true });

  const entries = [];
  let before = 0;
  let after = 0;

  for (const asset of assets) {
    const file = join(ROOT, asset.src);
    if (!existsSync(file)) {
      console.error(`원본 없음: ${asset.src}`);
      process.exitCode = 1;
      continue;
    }
    const meta = await sharp(file).metadata();
    const quality = asset.quality ?? defaults.quality;
    const format = asset.format ?? defaults.format;
    const widths = usableWidths(asset.widths, meta.width);
    const originalSize = statSync(file).size;
    before += originalSize;

    const outputs = [];
    for (const width of widths ?? [null]) {
      const buffer = await encode(file, {
        width,
        format,
        quality,
        effort: defaults.effort,
      });
      const name = `${basename(asset.src).replace(/\.[^.]+$/, '')}${width ? `-${width}` : ''}.${format}`;
      writeFileSync(join(outAbs, name), buffer);
      const real = await sharp(buffer).metadata();
      outputs.push({
        file: name,
        width: real.width,
        height: real.height,
        bytes: buffer.length,
      });
      after += buffer.length;
    }

    entries.push({ id: asset.id, sizes: asset.sizes, outputs });
    const biggest = outputs[outputs.length - 1];
    console.log(
      `${asset.id.padEnd(18)} ${String(`${meta.width}x${meta.height}`).padStart(10)} ${kb(originalSize).padStart(8)}` +
        ` → ${outputs
          .map((o) => `${o.width}w ${kb(o.bytes)}`)
          .join(', ')
          .padEnd(30)} ${pct(originalSize, biggest.bytes).padStart(6)}`,
    );
  }

  const manifestAbs = join(ROOT, manifestPath);
  mkdirSync(dirname(manifestAbs), { recursive: true });
  writeFileSync(manifestAbs, manifestSource(entries));

  // public/ 직행 자산. manifest 에 들어가지 않고 index.html 이 경로로 직접 가리킨다.
  for (const asset of publicAssets ?? []) {
    const file = join(ROOT, asset.src);
    if (!existsSync(file)) {
      console.error(
        `원본 없음: ${asset.src} (이미 옮겼다면 config 의 src 를 고친다)`,
      );
      process.exitCode = 1;
      continue;
    }
    const originalSize = statSync(file).size;
    const outAbsPublic = join(ROOT, asset.outDir);
    mkdirSync(outAbsPublic, { recursive: true });
    for (const out of asset.outputs) {
      const buffer = await encode(file, {
        width: out.width,
        format: asset.format ?? defaults.format,
        quality: out.quality ?? asset.quality ?? defaults.quality,
        effort: defaults.effort,
      });
      writeFileSync(join(outAbsPublic, out.name), buffer);
      console.log(
        `${out.name.padEnd(18)} ${String(`${out.width}px`).padStart(10)} ${kb(originalSize).padStart(8)}` +
          ` → ${kb(buffer.length).padEnd(33)} ${pct(originalSize, buffer.length).padStart(6)}`,
      );
    }
  }

  console.log(
    `\n원본 합계 ${kb(before)} → 최대폭 기준 산출물 합계 ${kb(after)}`,
  );
  console.log(`manifest: ${manifestPath} (${entries.length}개)`);
  console.log(
    '화질은 바이트로 증명되지 않는다. 글자·투명 경계·알 착지를 화면에서 확인할 것.',
  );
}

if (process.argv.includes('--compare')) await compare();
else await build();
