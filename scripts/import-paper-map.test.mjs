import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { marked } from 'marked';
import { normalizeMarkdown, parseFrontMatter, publicUrl, readingStage } from './import-paper-map.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const data = JSON.parse(await fs.readFile(path.join(root, 'content/paper-map/papers.json'), 'utf8'));

test('published records have unique stable identifiers and valid public fields', () => {
  assert(data.papers.length > 0);
  assert.equal(new Set(data.papers.map(p => p.slug)).size, data.papers.length);
  assert.equal(data.source.notes.length, data.papers.length);
  for (const paper of data.papers) {
    assert.match(paper.slug, /^[a-z\d][a-z\d_-]*$/i);
    assert(paper.title.trim());
    for (const key of ['summary', 'pros', 'cons', 'thoughts', 'body']) assert.equal(typeof paper[key], 'string');
    assert(!paper.paperUrl || publicUrl(paper.paperUrl));
  }
});

test('direct Obsidian snapshots contain only public projections with matching hashes', () => {
  if (data.source.kind !== 'obsidian') return;
  assert.equal(data.source.hashScope, 'public-fields');
  assert.deepEqual(data.source.assets, []);
  for (const paper of data.papers) {
    assert.equal(paper.body, '');
    assert.deepEqual(paper.images, []);
    const note = data.source.notes.find(note => note.file === paper.sourcePath);
    assert.equal(note.sha256, crypto.createHash('sha256').update(JSON.stringify(paper)).digest('hex'));
  }
});

test('reading stages retain explicit values and infer known statuses', () => {
  assert.equal(readingStage('值得复盘', ['已精读']), '值得复盘');
  assert.equal(readingStage('', ['AI读']), '粗读');
  assert.equal(readingStage('', ['已精读']), '精读');
  assert.equal(readingStage('', []), '未读');
});

test('Markdown filtering retains labels but blocks private and executable targets', () => {
  const original = [
    '[a](javascript:alert(1))', '[b](data:text/html,hello)', '[c](file:///private/document.pdf)',
    '[d](obsidian://open?vault=example)', '[e](zotero://select/library/items/EXAMPLE)',
    '[f](javascript&#58;alert%281%29)', '[g](javascript%3Aalert%281%29)',
    '[h][bad]', '[bad]: javascript:alert(1)',
    '![missing](../images/not-imported.png)', '[anchor](#section)',
    '[public](https://example.test/a(b))', '<img src=x onerror=alert(1)>',
    '<script>alert(1)</script>', '<https://example.test/>',
  ].join('\n\n');
  const normalized = normalizeMarkdown(original);
  const rendered = marked.parse(normalized);
  assert.doesNotMatch(rendered, /<(?:script|img)\b/i);
  assert.doesNotMatch(rendered, /(?:href|src)="(?:javascript|data|file|obsidian|zotero|\.\.)/i);
  assert.ok(rendered.includes('href="#section"'));
  assert.ok(rendered.includes('href="https://example.test/a%28b%29"'));
  assert.ok(rendered.includes('&lt;script&gt;'));
  for (const label of ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'missing']) assert.ok(normalized.includes(label));
  for (const paper of data.papers) {
    assert.doesNotMatch(JSON.stringify(paper), /(?:file|obsidian|zotero):\/\/|[A-Z]:\\\\/i);
    for (const field of ['summary', 'pros', 'cons', 'thoughts', 'body']) {
      marked.walkTokens(marked.lexer(paper[field]), (token) => {
        assert.notEqual(token.type, 'html');
        if (token.type === 'link' || token.type === 'image') {
          assert.ok(publicUrl(token.href) || /^#/.test(token.href) || paper.images.some((image) => image.url === token.href));
        }
      });
    }
  }
});

test('front matter parser refuses unsupported or ambiguous structures', () => {
  assert.throws(() => parseFrontMatter('---\ntitle: a\ntitle: b\n---\n'), /Duplicate/);
  assert.throws(() => parseFrontMatter('---\ntitle: !!js/function bad\n---\n'), /Unsupported/);
  assert.throws(() => parseFrontMatter('---\ntitle: |\n  text\n---\n'), /Unsupported/);
  assert.equal(publicUrl('javascript:alert(1)'), '');
  assert.equal(publicUrl('https://user:password@example.test'), '');
});
