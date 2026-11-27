import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { renderMapPage } from "./paper-map-template.mjs";

const root = new URL("../", import.meta.url);
const { papers, source } = JSON.parse(await fs.readFile(new URL("content/paper-map/papers.json", root), "utf8"));
const links = JSON.parse(await fs.readFile(new URL("content/paper-map/reading-links.json", root), "utf8"));
const records = papers.map(paper => ({ ...paper, readingUrl: links[paper.slug] || "" }));
const html = renderMapPage({ papers: records, source });

test("only curated reading notes get a link, independent of reading stage", () => {
  assert.equal((html.match(/class="map-note-link"/g) || []).length, records.filter(paper => paper.readingUrl).length);
  const withoutCurated = renderMapPage({ papers, source });
  assert(!withoutCurated.includes('class="map-note-link"'));
  for (const paper of papers) assert(!html.includes(`href="./${paper.slug}/"`));
});

test("raw exported annotations stay out of both the page and its client payload", () => {
  const draft = "UNORGANIZED_ZOTERO_BODY_MUST_NOT_BE_PUBLISHED";
  const output = renderMapPage({ papers: records.map(paper => ({ ...paper, body: draft })), source });
  assert(!output.includes(draft));
  assert(!output.includes("Zotero 注释导入"));
  assert(!output.includes("博客精读"));
  assert(!output.includes('class="map-related"'));
});

test("empty critiques do not create empty expansion controls", () => {
  const empty = { ...records[0], summary: "", pros: "", cons: "", thoughts: "" };
  const output = renderMapPage({ papers: [empty], source });
  assert(!output.includes('aria-controls="map-notes-'));
  const filled = renderMapPage({ papers: [{ ...empty, thoughts: "保留我的个人判断" }], source });
  assert(filled.includes("保留我的个人判断"));
  assert(filled.includes("aria-controls="));
});

test("public inline content renders formatting without executable markup or links", () => {
  const sample = { ...records[0], summary: '**重点** <img src=x onerror=alert(1)> [bad](javascript:alert) [good](https://example.com/)', readingUrl: 'javascript:alert(1)' };
  const output = renderMapPage({ papers: [sample], source });
  assert(output.includes("<strong>重点</strong>"));
  assert(!output.includes("<img src=x"));
  assert(!output.includes('href="javascript:'));
  assert(output.includes('href="https://example.com/"'));
});

test("generated map output contains no automatically published raw-note pages", async () => {
  const manifest = JSON.parse(await fs.readFile(new URL("dist/papers/manifest.json", root), "utf8"));
  assert.deepEqual(manifest, ["index.html"]);
  for (const paper of papers) {
    assert.equal(await fs.stat(new URL(`dist/papers/${paper.slug}/index.html`, root)).catch(() => null), null);
  }
  assert.equal(await fs.readFile(new URL("dist/papers/index.html", root), "utf8"), html);
});

test("homepage places Series first and shows the latest three notes", async () => {
  const home = await fs.readFile(new URL("dist/index.html", root), "utf8");
  assert(home.indexOf('id="series"') < home.indexOf('id="connectionism"'));
  const recent = home.split("<!-- content:connectionism:start -->")[1].split("<!-- content:connectionism:end -->")[0];
  assert.equal((recent.match(/class="post-item"/g) || []).length, 3);
  const dates = [...recent.matchAll(/datetime="([^"]+)"/g)].map(match => match[1]);
  assert.deepEqual(dates, [...dates].sort().reverse());
  const series = home.split("<!-- content:series:start -->")[1].split("<!-- content:series:end -->")[0];
  const hrefs = [...series.matchAll(/href="([^"]+)"/g)].map(match => match[1].split(/[?#]/)[0]);
  for (const href of hrefs) assert((await fs.stat(new URL(`dist/${href}index.html`, root))).isFile(), fileURLToPath(root) + href);
  assert(series.includes("./notes/?series=Paper%20Reading"));
  assert(series.includes("./notes/?series=Chip%20Design"));
});

test("Notes archive exposes every published article, including older imported notes", async () => {
  const notes = await fs.readFile(new URL('dist/notes/index.html', root), 'utf8');
  const directories = await fs.readdir(new URL('content/posts/', root), { withFileTypes: true });
  let count = 0;
  for (const directory of directories.filter(entry => entry.isDirectory())) {
    const source = await fs.readFile(new URL(`content/posts/${directory.name}/index.md`, root), 'utf8').catch(() => null);
    if (!source) continue;
    const slug = source.match(/^slug: (.+)$/m)[1].trim();
    assert(notes.includes(`href="../blog/${slug}/"`), slug);
    count++;
  }
  assert.equal((notes.match(/class="post-item"/g) || []).length, count);
});
