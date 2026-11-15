import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { marked } from 'marked';
import { importPaperMap, normalizeMarkdown, parseFrontMatter, publicUrl, readingStage } from './import-paper-map.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const source = process.env.PAPER_MAP_SOURCE || path.join(root, 'output/map-integration/upstream');
const sourceAvailable = await fs.access(path.join(source, 'obsidian/001_Paper_note_in')).then(() => true, () => false);
const requiresSource = { skip: sourceAvailable ? false : 'Upstream snapshot is unavailable; set PAPER_MAP_SOURCE to run source comparisons.' };
const output = path.join(root, 'content/paper-map');
const commit = 'd2d140185906e25bf013759b143f8364f8b1cde9';
const data = JSON.parse(await fs.readFile(path.join(output, 'papers.json'), 'utf8'));
const bySlug = Object.fromEntries(data.papers.map((paper) => [paper.slug, paper]));
const plainLinks = (value) => value.replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/\[\[([^\]]+)\]\]/g, '$1');

test('all nine original records and their reading status remain intact', () => {
  assert.equal(data.papers.length, 9);
  assert.equal(new Set(data.papers.map((paper) => paper.slug)).size, 9);
  assert.equal(data.source.commit, commit);
  assert.deepEqual(bySlug.atrebbq.status, ['已读', '已精读', '评估未读']);
  assert.equal(bySlug.atrebbq.stage, '精读');
  assert.deepEqual(bySlug.zhangfast.status, ['AI读']);
  assert.equal(bySlug.zhangfast.stage, '粗读');
  assert.equal(bySlug.liu2021scalable.stage, '未读');
  assert.deepEqual(bySlug.shan2025occamy.topics, ['FPGA', 'Buffer Management', '硬件实现']);
  assert.deepEqual(bySlug.wu2024mccsa.authors, ['Yongji Wu']);
  assert.equal(bySlug.shan2025occamy.venue, '');
  assert.equal(bySlug.atrebbq.paperUrl, '');
  assert.equal(readingStage('值得复盘', ['已精读']), '值得复盘');
});

test('empty template sections are not presented as authored reading notes', () => {
  const paper = bySlug.zhao2025insights;
  assert.equal(paper.stage, '精读');
  assert.deepEqual(paper.status, ['已精读']);
  for (const field of ['summary', 'pros', 'cons', 'thoughts', 'body']) assert.equal(paper[field], '');
  assert.equal(paper.paperUrl, 'https://doi.org/10.48550/arXiv.2505.09343');
  assert.doesNotMatch(bySlug.cao2024crux.body, /\*\*缺点|\*\*感想|^- [123]$/m);
  // This unusual value is present in the source; it is preserved, not interpreted.
  assert.equal(bySlug.wang2023roar.pros, '111');
});

test('all original inline summaries and critiques preserve their full wording', requiresSource, async () => {
  const fields = { oneSentence: 'summary', pros: 'pros', cons: 'cons', thoughts: 'thoughts' };
  let checked = 0;
  for (const paper of data.papers) {
    const raw = await fs.readFile(path.join(source, paper.sourcePath), 'utf8');
    const { content } = parseFrontMatter(raw);
    for (const [original, field] of Object.entries(fields)) {
      const match = content.match(new RegExp(`^\\s*(?:-\\s*)?${original}::[ \\t]*(.+)$`, 'm'));
      if (!match) continue;
      const expected = plainLinks(match[1].trim());
      if (expected === '(在这里输入总结)') continue;
      assert.equal(plainLinks(paper[field]), expected, `${paper.slug}: ${field} must not lose text`);
      if (!expected) continue;
      assert.ok(plainLinks(paper.body).includes(expected), `${paper.slug}: ${field} must remain in the body`);
      checked += 1;
    }
  }
  assert.equal(checked, 18);
});

test('every imported annotation paragraph survives with its page label', requiresSource, async () => {
  let checked = 0;
  for (const paper of data.papers) {
    const raw = await fs.readFile(path.join(source, paper.sourcePath), 'utf8');
    const originalQuotes = raw.replace(/\r\n/g, '\n').split('\n').filter((line) => /^>\s*\S/.test(line));
    const importedQuotes = paper.body.split('\n').filter((line) => /^>\s*\S/.test(line));
    assert.equal(importedQuotes.length, originalQuotes.length, `${paper.slug}: annotation count`);
    for (const quote of originalQuotes) {
      const expected = quote.replace(/\[([^\]]+)\]\(zotero:\/\/[^)]+\)/g, '$1').replaceAll('<', '&lt;').trim();
      assert.ok(importedQuotes.some((line) => line.trim() === expected), `${paper.slug}: annotation wording`);
      checked += 1;
    }
  }
  assert.equal(checked, 399);
});

test('all nine original images are byte-identical and resolve from paper detail pages', async () => {
  assert.equal(data.source.assets.length, 9);
  let imageCount = 0;
  for (const asset of data.source.assets) {
    const imported = await fs.readFile(path.join(output, asset.file));
    if (sourceAvailable) {
      const original = await fs.readFile(path.join(source, asset.source));
      assert.ok(original.equals(imported), asset.file);
    }
    assert.equal(crypto.createHash('sha256').update(imported).digest('hex'), asset.sha256);
  }
  for (const paper of data.papers) {
    const tokens = marked.lexer(paper.body);
    const imageTokens = [];
    marked.walkTokens(tokens, (token) => { if (token.type === 'image') imageTokens.push(token); });
    assert.equal(imageTokens.length, paper.images.length, paper.slug);
    for (const token of imageTokens) {
      const url = new URL(token.href, `https://example.test/blog/papers/${paper.slug}/`);
      assert.ok(url.pathname.startsWith('/blog/papers/images/'));
      assert.ok(paper.images.some((image) => image.url === token.href && image.alt === token.text));
      imageCount += 1;
    }
  }
  assert.equal(imageCount, 9);
});

test('unresolved resources are recorded, and MCCS figures are not guessed into placeholders', () => {
  assert.ok(bySlug.atrebbq.unresolvedAssets.some((issue) => issue.target === 'BBQ2024Hugo.canvas'));
  assert.ok(bySlug.shan2025occamy.unresolvedAssets.some((issue) => issue.target === 'Occamy2025.canvas'));
  assert.ok(bySlug.wu2024mccsa.unresolvedAssets.some((issue) => issue.target === 'annotation.imageRelativePath'));
  assert.ok(bySlug.atrebbq.body.includes('BBQ2024Hugo.canvas'));
  const [main, appendix] = bySlug.wu2024mccsa.body.split('## 附图');
  assert.doesNotMatch(main, /!\[/);
  assert.equal((appendix.match(/!\[/g) || []).length, 4);
  assert.doesNotMatch(bySlug.wu2024mccsa.body, /annotation\.imageRelativePath/);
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

test('re-import check is deterministic and verifies every note provenance hash', requiresSource, async () => {
  const checked = await importPaperMap({ source, output, commit, check: true });
  assert.deepEqual(checked, data);
  for (const note of data.source.notes) {
    const bytes = await fs.readFile(path.join(source, note.file));
    assert.equal(crypto.createHash('sha256').update(bytes).digest('hex'), note.sha256);
  }
});
