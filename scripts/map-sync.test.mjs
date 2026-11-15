import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { execFileSync } from 'node:child_process';
import { readObsidianMap, checkRemovals, importPaperMap } from './import-paper-map.mjs';
import { mapDiff, removeOwnedTemporary, waitForDeployment, hasOwnedChanges } from './publish-map.mjs';

async function fixture(callback) {
  const parent = await fs.realpath(os.tmpdir());
  const directory = await fs.mkdtemp(path.join(parent, 'map-test-'));
  try { await callback(directory); }
  finally {
    const resolved = await fs.realpath(directory);
    assert.equal(path.dirname(resolved), parent);
    assert(path.basename(resolved).startsWith('map-test-'));
    await fs.rm(resolved, { recursive: true });
  }
}
const note = (flag = 'true', body = '') => `---\ntype: paper\nmapPublish: ${flag}\ntitle: My paper\nyear: "2024"\npublicationTitle: "#SIGCOMM"\ntopics: ["#GPU"]\nstatus: "#已精读"\n---\noneSentence:: 我的原话，不改表达。\n\n## 优点\npros:: 第一条\n第二条\n\n## 缺点\ncons::\n\n## 感想\nthoughts:: 保留疑问？\n\n## Zotero 原始批注\n${body}`;

test('direct import preserves authored multiline summaries and excludes raw annotations and local metadata', async () => fixture(async dir => {
  await fs.writeFile(path.join(dir, '@paper.md'), note('true', 'PRIVATE_ANNOTATION_SENTINEL file:///private.pdf'));
  await fs.writeFile(path.join(dir, '@draft.md'), note('false'));
  await fs.writeFile(path.join(dir, '@unmarked.md'), 'unstructured private scratchpad');
  const { data } = await readObsidianMap(dir);
  assert.equal(data.papers.length, 1);
  const paper = data.papers[0];
  assert.equal(paper.summary, '我的原话，不改表达。');
  assert.equal(paper.pros, '第一条\n第二条');
  assert.equal(paper.cons, '');
  assert.equal(paper.thoughts, '保留疑问？');
  assert.equal(paper.venue, 'SIGCOMM');
  assert.equal(paper.stage, '精读');
  assert(!JSON.stringify(data).includes('PRIVATE_ANNOTATION_SENTINEL'));
  assert(!JSON.stringify(data).includes(dir));
  await fs.writeFile(path.join(dir, '@paper.md'), note('true', 'DIFFERENT_PRIVATE_TEXT'));
  assert.deepEqual((await readObsidianMap(dir)).data, data, 'private-only edits do not trigger synchronization');
}));

test('new public notes change the count without fixed sample limits; unpublishing must be explicit', async () => fixture(async dir => {
  await fs.writeFile(path.join(dir, '@a.md'), note());
  const before = (await readObsidianMap(dir)).data;
  await fs.writeFile(path.join(dir, '@b.md'), note());
  const after = await readObsidianMap(dir);
  assert.deepEqual(mapDiff(before, after.data).added, ['b']);
  assert.throws(() => checkRemovals(after.data, before, new Map([['a', true]])), /missing/);
  assert.throws(() => checkRemovals(after.data, before, new Map([['a', true], ['b', null]])), /missing/);
  checkRemovals(after.data, before, new Map([['a', true], ['b', false]]));
}));

test('invalid publish flags, missing titles and malformed public URLs stop the import', async () => fixture(async dir => {
  const file = path.join(dir, '@a.md');
  for (const text of [note('yes'), note('"true"'), note().replace('title: My paper', 'title: '), note().replace('title: My paper', 'title: My paper\npaperUrl: javascript:alert(1)')]) {
    await fs.writeFile(file, text);
    await assert.rejects(readObsidianMap(dir));
  }
  await fs.writeFile(file, note('false'));
  await assert.rejects(readObsidianMap(dir), /refusing to empty/);
}));

test('historical repository imports still work with a source commit', async () => fixture(async dir => {
  const notes = path.join(dir, 'obsidian/001_Paper_note_in');
  await fs.mkdir(notes, { recursive: true });
  await fs.writeFile(path.join(notes, '@paper.md'), note());
  const output = path.join(dir, 'export');
  const commit = 'a'.repeat(40);
  const first = await importPaperMap({ source: dir, output, commit });
  assert.equal(first.papers.length, 1);
  assert.equal(first.papers[0].summary, '我的原话，不改表达。');
  assert.deepEqual(await importPaperMap({ source: dir, output, commit, check: true }), first);
}));

test('cleanup refuses directories that are not owned job children', async () => fixture(async dir => {
  const unrelated = path.join(dir, 'keep-me');
  await fs.mkdir(unrelated);
  await assert.rejects(removeOwnedTemporary(unrelated, dir), /Refusing/);
  assert((await fs.stat(unrelated)).isDirectory());
  const job = await fs.mkdtemp(path.join(dir, 'job-'));
  await removeOwnedTemporary(job, dir);
  await assert.rejects(fs.stat(job), { code: 'ENOENT' });
}));

test('deployment waits for the matching commit and reports failure or timeout honestly', async () => {
  const sha = 'a'.repeat(40);
  const complete = { databaseId: 2, headSha: sha, status: 'completed', conclusion: 'success', url: 'https://example.test/run' };
  let calls = 0;
  const result = await waitForDeployment(sha, { log: () => {}, attempts: 3, delay: async () => {}, query: async () => ++calls < 2 ? [{ ...complete, headSha: 'other' }] : [complete] });
  assert.equal(result, complete);
  await assert.rejects(waitForDeployment(sha, { log: () => {}, attempts: 1, delay: async () => {}, query: async () => [{ ...complete, conclusion: 'failure' }] }), /deployment failure/);
  await assert.rejects(waitForDeployment(sha, { log: () => {}, attempts: 1, delay: async () => {}, query: async () => [] }), /still pending/);
});

test('publish guard detects staged, unstaged and new owned files but ignores unrelated edits and line endings', async () => fixture(async dir => {
  const git = args => execFileSync('git', args, { cwd: dir, windowsHide: true, stdio: 'pipe' });
  git(['init', '--quiet']);
  git(['config', 'core.autocrlf', 'true']);
  git(['config', 'core.safecrlf', 'false']);
  await fs.writeFile(path.join(dir, 'map.txt'), 'original\n');
  await fs.writeFile(path.join(dir, 'other.txt'), 'original\n');
  git(['add', '.']);
  git(['-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', 'commit', '--quiet', '-m', 'fixture']);
  await fs.writeFile(path.join(dir, 'map.txt'), 'original\r\n');
  await fs.writeFile(path.join(dir, 'other.txt'), 'unrelated edit\n');
  assert.equal(hasOwnedChanges(dir, ['map.txt']), false);
  await fs.writeFile(path.join(dir, 'map.txt'), 'changed\n');
  assert.equal(hasOwnedChanges(dir, ['map.txt']), true);
  git(['add', 'map.txt']);
  await fs.writeFile(path.join(dir, 'map.txt'), 'original\n');
  assert.equal(hasOwnedChanges(dir, ['map.txt']), true, 'staged edit must still block');
  await fs.writeFile(path.join(dir, 'new.txt'), 'new owned file\n');
  assert.equal(hasOwnedChanges(dir, ['new.txt']), true);
}));
