import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = name => readFileSync(new URL(`../../public/${name}`, import.meta.url), 'utf8');

test('pricing: each pack starts with the number the page shows (stored credits x 10)', () => {
  for (const name of ['pricing.html', 'pricing_ru.html', 'pricing_arm.html']) {
    const grid = read(name).split('data-payg-offers="">')[1];
    const titles = [...grid.matchAll(/mt-3 text-5xl[^>]*>([\d,\u202f]+) </g)].map(m => Number(m[1].replace(/\D/g, '')));
    const credits = [...grid.matchAll(/buy-credits[^>]*data-credits="(\d+)"/g)].slice(0, 4).map(m => Number(m[1]) * 10);
    assert.equal(titles.length, 4, name);
    assert.deepEqual(titles, credits, name);
  }
});

test('models: styled by its own stylesheet; the Tailwind script never holds up the page', () => {
  for (const name of ['models.html', 'models_ru.html', 'models_arm.html']) {
    const html = read(name);
    assert.match(html.split('</head>')[0], /href="\/models-tailwind\.css"/, name);
    assert.deepEqual(html.match(/<script[^>]*cdn\.tailwindcss\.com[^>]*>/g), ['<script defer src="https://cdn.tailwindcss.com">'], name);
  }
});
