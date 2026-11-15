import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { localAssetReferences } from './build-content.mjs';

test('collects local Markdown images, inline images, videos and posters without external assets', () => {
  const body = `![caption](figures/plot.png "Figure 1")
<video src="media/demo.mp4" poster="media/demo-poster.png"></video>
<video><source src='media/alternative.mp4'></video>
<img src="figures/inline.svg"><img src="figures/plot.png">
<img src="https://example.com/a.png"><source src="data:video/mp4;base64,AAA">`;
  assert.deepEqual(localAssetReferences(body), ['figures/plot.png', 'media/demo.mp4', 'media/demo-poster.png', 'media/alternative.mp4', 'figures/inline.svg']);
});

test('all published Ensō media are copied byte-for-byte into the site', async () => {
  const source = new URL('../content/posts/enso-osdi23/', import.meta.url);
  const output = new URL('../dist/blog/enso-osdi23/', import.meta.url);
  const body = await fs.readFile(new URL('index.md', source), 'utf8');
  const assets = localAssetReferences(body);
  assert.equal(assets.filter(name => name.endsWith('.mp4')).length, 6);
  for (const reference of assets) {
    assert((await fs.readFile(new URL(reference, source))).equals(await fs.readFile(new URL(reference, output))), reference);
  }
});
