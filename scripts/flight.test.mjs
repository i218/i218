// Run with node --test scripts/flight.test.mjs. No network or profile assets needed.
import test from 'node:test';
import assert from 'node:assert/strict';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

test('radar needs two active days for a route', async t => {
  const cwd = process.cwd();
  const dir = mkdtempSync(join(tmpdir(), 'flight-test-'));
  t.after(() => {
    process.chdir(cwd);
    rmSync(dir, { recursive: true, force: true });
  });
  process.chdir(dir);
  mkdirSync('assets');
  mkdirSync('scripts');
  copyFileSync(new URL('./flight.svg.tpl', import.meta.url), 'scripts/flight.svg.tpl');

  const today = Date.now();
  let calendar;
  t.mock.method(globalThis, 'fetch', async () => new Response(calendar));
  for (const n of [0, 1, 2]) {
    calendar = Array.from({ length: 365 }, (_, i) => {
      const date = new Date(today - (364 - i) * 86400000).toISOString().slice(0, 10);
      const count = i < n ? 1 : 0;
      return `<td id="d${i}" data-date="${date}" data-level="${count}"></td>` +
        `<tool-tip for="d${i}">${count ? '1 contribution' : 'No contributions'} on ${date}</tool-tip>`;
    }).join('');
    await import(`./flight.mjs?days=${n}`);
    for (const theme of ['light', 'dark']) {
      const svg = readFileSync(`assets/flight-${theme}.svg`, 'utf8');
      assert.equal(svg.includes('NO SIGNAL'), n < 2);
      assert.equal(svg.includes('<animateMotion'), n >= 2);
      assert.equal(svg.includes('stroke-dashoffset'), n >= 2);
      assert.equal((svg.match(/class="waypoint"/g) || []).length, n < 2 ? 0 : n);
      for (const [tag, times] of svg.matchAll(/<animate[^>]*keyTimes="([^"]+)"[^>]*>/g)) {
        const keys = times.split(';').map(Number);
        assert.equal(keys.length, tag.match(/(?:values|keyPoints)="([^"]+)"/)[1].split(';').length);
        assert.equal(keys[0], 0);
        assert.equal(keys.at(-1), 1);
        assert(keys.every((v, i) => !i || v > keys[i-1]));
      }
    }
  }
});
