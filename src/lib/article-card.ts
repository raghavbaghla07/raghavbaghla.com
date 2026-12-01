import { createRequire } from 'node:module';
import sharp from 'sharp';
import { xmlText } from './xml-text.ts';

const require = createRequire(import.meta.url);
const fontfile = require.resolve('@fontsource/montserrat/files/montserrat-latin-400-normal.woff');
const formats = { landscape: [1200, 630], square: [1080, 1080], story: [1080, 1920] } as const;
export type CardFormat = keyof typeof formats;

export async function renderArticleCard(title: string, collection: string, format: CardFormat) {
  const [width, height] = formats[format];
  const inset = 76;
  const column = width - inset * 2;
  // Leave a safe margin for social apps that overlay controls on tall images.
  const edge = format === 'story' ? 230 : inset;
  async function lettering(text: string, size: number, color: string, maxHeight: number) {
    return sharp({ text: {
      text: `<span foreground="${color}">${xmlText(text)}</span>`,
      fontfile, font: `Montserrat ${size}`, rgba: true, width: column, wrap: 'word-char',
    } }).resize({ width: column, height: maxHeight, fit: 'inside', withoutEnlargement: true }).png().toBuffer({ resolveWithObject: true });
  }
  const [label, heading, signature] = await Promise.all([
    lettering(collection.toUpperCase(), 24, '#d4bd9b', 55),
    lettering(title, format === 'landscape' ? 62 : 76, '#f1ede5', height - edge * 2 - 140),
    lettering('raghavbaghla.com', 26, '#d4bd9b', 50),
  ]);
  const line = { create: { width: column, height: 2, channels: 4 as const, background: '#625547' } };
  return sharp({ create: { width, height, channels: 3, background: '#13110f' } })
    .composite([
      { input: label.data, left: inset, top: edge },
      { input: line, left: inset, top: edge + 58 },
      { input: heading.data, left: inset, top: Math.round((height - heading.info.height) / 2) },
      { input: line, left: inset, top: height - edge - 58 },
      { input: signature.data, left: inset, top: height - edge - signature.info.height },
    ]).png().toBuffer();
}
