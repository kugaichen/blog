import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { marked } from 'marked';

const REPOSITORY = 'https://github.com/kugaichen/paper-reading-map';
const NOTE_DIRECTORY = 'obsidian/001_Paper_note_in';
const FIELD_NAMES = {
  summary: ['oneSentence', '一句话总结'],
  pros: ['pros', '优点', '优点 (Pros)', 'Pros'],
  cons: ['cons', '缺点', '缺点 (Cons)', 'Cons'],
  thoughts: ['thoughts', '感想', '感想 (Thoughts)', 'Thoughts'],
};
const STAGES = new Set(['未读', '粗读', '精读', '值得复盘']);
const sha256 = (bytes) => crypto.createHash('sha256').update(bytes).digest('hex');
const posix = (value) => value.split(path.sep).join('/');
const unquote = (value) => String(value ?? '').trim().replace(/^(["'])([\s\S]*)\1$/, '$2');
const token = (value) => unquote(value).replace(/^#+/, '').trim();
const distinct = (values) => [...new Set(values.filter(Boolean))];

// The upstream notes use scalar values, block lists and inline string lists.
// Reject unsupported YAML constructs instead of silently dropping their data.
function scalar(value) {
  const text = value.trim();
  if (/^[!&*]|^[>|]$/.test(text)) throw new Error('Unsupported front matter construct');
  if (text.startsWith('[')) {
    if (!text.endsWith(']')) throw new Error('Unclosed front matter list');
    return (text.slice(1, -1).match(/"(?:\\.|[^"\\])*"|'[^']*'|[^,]+/g) || []).map(unquote);
  }
  return unquote(text);
}

export function parseFrontMatter(raw) {
  const match = raw.match(/^\uFEFF?---\r?\n([\s\S]*?)\r?\n---\r?\n?/);
  if (!match) throw new Error('Paper note requires front matter');
  const data = {};
  let key = '';
  for (const line of match[1].split(/\r?\n/)) {
    if (!line.trim() || /^\s*#/.test(line)) continue;
    const item = line.match(/^\s+-\s+(.*)$/);
    if (item) {
      if (!key || (data[key] && !Array.isArray(data[key]))) throw new Error('Invalid front matter list');
      if (!Array.isArray(data[key])) data[key] = [];
      data[key].push(scalar(item[1]));
      continue;
    }
    const property = line.match(/^([A-Za-z][A-Za-z0-9_-]*):\s*(.*)$/);
    if (!property) throw new Error('Unsupported front matter line');
    key = property[1];
    if (Object.hasOwn(data, key)) throw new Error(`Duplicate front matter field: ${key}`);
    data[key] = scalar(property[2]);
  }
  return { data, content: raw.slice(match[0].length).replace(/\r\n/g, '\n') };
}

function tokens(value, splitHashes = false) {
  const items = Array.isArray(value) ? value : value ? [value] : [];
  return distinct(items.flatMap((item) => {
    const text = String(item);
    return (splitHashes ? text.split(/\s+#|[,;；、]/) : [text]).map(token);
  }));
}

export function readingStage(explicit, status) {
  const stage = token(explicit);
  if (stage) return stage;
  if (status.includes('值得复盘')) return '值得复盘';
  if (status.includes('已精读') || status.includes('精读')) return '精读';
  if (status.some((item) => ['已读', 'AI读', '未读完', '没读实现和评估', '评估未读', '粗读'].includes(item))) return '粗读';
  return '未读';
}

export function publicUrl(value) {
  const text = unquote(value);
  try {
    const url = new URL(text);
    return ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password ? url.href : '';
  } catch { return ''; }
}

function hasContent(text) {
  return Boolean(String(text)
    .replace(/^#{1,6}\s+.*$/gm, '')
    .replace(/^\s*\*\*[^\n]*\*\*[:：]?\s*$/gm, '')
    .replace(/^\s*(?:[-*]\s*(?:[123])?|---+)\s*$/gm, '')
    .replace(/\(?在这里输入总结\)?|（在这里输入总结）/g, '')
    .trim());
}

function field(content, names) {
  const escaped = names.map((name) => name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
  const lines = content.split('\n');
  const inline = new RegExp(`^\\s*(?:[-*]\\s*)?(?:${escaped})\\s*:{1,2}\\s*(.*)$`, 'i');
  const isBoundary = (line) => /^#{1,6}\s|^\s*---|^\s*\*\*.*\*\*[:：]?\s*$/.test(line)
    || /^\s*(?:[-*]\s*)?(?:oneSentence|pros|cons|thoughts)\s*::/i.test(line);
  for (let i = 0; i < lines.length; i += 1) {
    const matched = lines[i].match(inline);
    const label = lines[i].replace(/^#+\s*/, '').replaceAll('**', '').replace(/[:：]\s*$/, '').trim();
    if (!matched && !names.some((name) => name.toLowerCase() === label.toLowerCase())) continue;
    const collected = matched ? [matched[1]] : [];
    for (let j = i + 1; j < lines.length && !isBoundary(lines[j]); j += 1) collected.push(lines[j]);
    const value = collected.join('\n').trim();
    if (hasContent(value)) return value;
  }
  return '';
}

function removeEmptySections(markdown) {
  let text = markdown.replace(/^(\*\*[^\n]+\*\*[:：]?)[ \t]*\n([\s\S]*?)(?=^\*\*[^\n]+\*\*[:：]?[ \t]*$|^#{1,6}\s|^\s*---|$(?![\s\S]))/gm,
    (whole, _heading, content) => hasContent(content) ? whole : '');
  const maximumPasses = [...text.matchAll(/^#{1,6}\s+.+$/gm)].length + 1;
  for (let pass = 0; pass < maximumPasses; pass += 1) {
    const headings = [...text.matchAll(/^(#{1,6})\s+.+$/gm)];
    let changed = false;
    for (let i = headings.length - 1; i >= 0; i -= 1) {
      const start = headings[i].index;
      const next = headings.slice(i + 1).find((item) => item[1].length <= headings[i][1].length);
      const end = next?.index ?? text.length;
      if (!hasContent(text.slice(start, end))) {
        text = text.slice(0, start) + text.slice(end);
        changed = true;
        break; // Re-index headings after each deletion.
      }
    }
    if (!changed) break;
  }
  return text.replace(/\n{3,}/g, '\n\n').trim();
}

async function walk(directory) {
  const files = [];
  for (const entry of await fs.readdir(directory, { withFileTypes: true })) {
    if (entry.isSymbolicLink()) throw new Error('Source symlinks are not supported');
    const file = path.join(directory, entry.name);
    if (entry.isDirectory()) files.push(...await walk(file));
    else files.push(file);
  }
  return files.sort();
}

function allowedMarkdownUrl(value, context, isImage) {
  const url = publicUrl(value);
  if (url && url !== 'https://doi.org/') return url;
  if (!isImage && /^#[^\s<>]+$/.test(value)) return value;
  if (isImage && context.assets.some((asset) => '../' + asset.output === value)) return value;
  return '';
}

function cleanLinks(markdown, context) {
  const sanitize = (token) => {
    const url = allowedMarkdownUrl(token.href, context, token.type === 'image');
    let label = token.text;
    if (token.tokens) marked.walkTokens(token.tokens, (child) => {
      if (child.type === 'link' || child.type === 'image') label = label.replaceAll(child.raw, sanitize(child));
    });
    if (!url || !label.trim()) return label;
    return `${token.type === 'image' ? '!' : ''}[${label}](${url.replaceAll('(', '%28').replaceAll(')', '%29')})`;
  };
  const tokens = marked.lexer(markdown);
  const replacements = [];
  marked.walkTokens(tokens, (token) => {
    if (token.type === 'link' || token.type === 'image') replacements.push([token.raw, sanitize(token)]);
  });
  let result = markdown;
  for (const [raw, safe] of replacements) result = result.replaceAll(raw, safe);
  // All recognized reference links are now inline; discard their definitions too.
  result = result.replace(/^ {0,3}\[[^\]\n]+\]:[^\n]*(?:\n[ \t]+["'(][^\n]*)?/gm, '');
  return result;
}

export function normalizeMarkdown(markdown, context = { assets: [], used: new Set(), issues: [] }) {
  let text = String(markdown || '').replace(/\r\n/g, '\n');
  text = text.replace(/%%[\s\S]*?%%/g, '');
  // These citation lines contain only private application/file links.
  text = text.replace(/^\s*-\s*\*\*(?:Zotero Link|PDF Link)\*\*:[^\n]*$/gm, '');
  text = text.replace(/!\[\[([^\]]+)\]\]/g, (_whole, value) => {
    const target = value.split('|')[0];
    const normalized = target.replaceAll('\\', '/').replace(/^001_Paper_note_in\//, '');
    const matches = context.assets.filter((asset) => asset.relative === normalized
      || (!normalized.includes('/') && path.posix.basename(asset.relative) === normalized));
    if (matches.length === 1) {
      const asset = matches[0];
      context.used.add(asset.relative);
      return `![${path.posix.basename(asset.relative)}](../${asset.output})`;
    }
    context.issues.push({ kind: 'unresolved-attachment', target: path.posix.basename(normalized) });
    return target === 'annotation.imageRelativePath' ? '' : path.posix.basename(normalized);
  });
  text = text.replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_whole, target, alias) => {
    const name = path.posix.basename(target.replaceAll('\\', '/'));
    context.issues.push({ kind: 'unresolved-note', target: name });
    return alias || name;
  });
  text = cleanLinks(text, context);
  text = text.replace(/\b(?:zotero|obsidian|file):\/\/[^\s<>]+/gi, '')
    .replace(/(?<![A-Za-z])[A-Za-z]:[\\/][^\n<>]*/g, '')
    .replaceAll('<', '&lt;');
  text = text.replace(/^\s*(?:[-*]\s*)?(?:oneSentence|pros|cons|thoughts)\s*::\s*/gm, '');
  text = text.replace(/^\s*-\s*\*\*(?:DOI|期刊\/会议)\*\*:\s*$/gm, '');
  marked.walkTokens(marked.lexer(text), (token) => {
    if ((token.type === 'link' || token.type === 'image') && !allowedMarkdownUrl(token.href, context, token.type === 'image')) {
      throw new Error('Unsupported Markdown link remained after normalization');
    }
    if (token.type === 'html') throw new Error('Raw HTML remained after normalization');
  });
  return text.trim();
}

// Direct mode intentionally exports no Zotero body, attachments or local vault path.
export async function readObsidianMap(directory) {
  const papers = [], notes = [], selection = new Map();
  const entries = await fs.readdir(directory, { withFileTypes: true });
  for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name, 'en'))) {
    if (!entry.isFile() || !entry.name.toLowerCase().endsWith('.md')) continue;
    const raw = await fs.readFile(path.join(directory, entry.name), 'utf8');
    const front = raw.match(/^\uFEFF?---\r?\n([\s\S]*?)\r?\n---/);
    const flags = front?.[1].match(/^mapPublish:.*$/gm) || [];
    const slug = entry.name.slice(0, -3).replace(/^@/, '');
    if (flags.length > 1 || (flags.length && !/^mapPublish:\s*(?:true|false)\s*$/.test(flags[0]))) {
      throw new Error(`${entry.name}: mapPublish must be an unquoted true or false`);
    }
    const selected = flags.length ? /^mapPublish:\s*true\s*$/.test(flags[0]) : null;
    if (selection.has(slug)) throw new Error(`Duplicate paper slug: ${slug}`);
    selection.set(slug, selected);
    if (!selected) continue;
    if (!/^[a-z\d][a-z\d_-]*$/i.test(slug)) throw new Error(`${entry.name}: unsupported paper identifier`);
    const { data, content } = parseFrontMatter(raw);
    if (!token(data.title)) throw new Error(`${entry.name}: title is required`);
    const context = { assets: [], used: new Set(), issues: [] };
    const values = {};
    for (const [name, aliases] of Object.entries(FIELD_NAMES)) {
      const explicit = data[name === 'summary' ? 'oneSentence' : name];
      const value = (Array.isArray(explicit) ? explicit.join('\n') : explicit) || field(content, aliases);
      values[name] = hasContent(value || '') ? normalizeMarkdown(value, context) : '';
    }
    const explicitUrl = data.paperUrl || data.url || data.paperURL || data.paperLink;
    if (explicitUrl && !publicUrl(explicitUrl)) throw new Error(`${entry.name}: invalid public paper URL`);
    const doi = token(data.doi || data.DOI).replace(/^https?:\/\/doi\.org\//i, '');
    const status = tokens(data.status, true), tags = tokens(data.tags, true);
    const year = String(data.year || '').match(/\b\d{4}\b/);
    const paper = {
      slug, title: token(data.title), year: year ? Number(year[0]) : null,
      venue: token(data.venueTag || data.publicationTitle || data.venue),
      publicationTitle: token(data.publicationTitle || data.venue),
      topics: tokens(data.topics).length ? tokens(data.topics) : tags.filter(item => !STAGES.has(item) && !status.includes(item)),
      stage: readingStage(data.readingStage, status), status, ...values,
      body: '', paperUrl: publicUrl(explicitUrl) || (/^10\.\d{4,9}\/\S+$/.test(doi) ? publicUrl('https://doi.org/' + doi) : ''),
      authors: tokens(data.authors), tags, images: [],
      sourcePath: entry.name, unresolvedAssets: context.issues,
    };
    papers.push(paper);
    // Hash the public projection only: private annotation edits do not trigger a release.
    notes.push({ file: entry.name, sha256: sha256(Buffer.from(JSON.stringify(paper))) });
  }
  if (!papers.length) throw new Error('No notes have mapPublish: true; refusing to empty the Map');
  papers.sort((a, b) => (b.year || 0) - (a.year || 0) || a.title.localeCompare(b.title, 'zh-CN'));
  return { data: { source: { kind: 'obsidian', schemaVersion: 1, hashScope: 'public-fields', notes, assets: [] }, papers }, selection };
}

export function checkRemovals(previous, next, selection) {
  const published = new Set(next.papers.map(paper => paper.slug));
  for (const paper of previous.papers) {
    if (!published.has(paper.slug) && selection.get(paper.slug) !== false) {
      throw new Error(`${paper.slug}: previously published note is missing or has no mapPublish flag; set mapPublish: false explicitly to unpublish`);
    }
  }
}

export async function importPaperMap({ source, output, commit, check = false }) {
  if (!/^[a-f\d]{40}$/i.test(commit || '')) throw new Error('--commit must be the 40-character source commit');
  const directory = path.resolve(source, NOTE_DIRECTORY);
  const files = await walk(directory);
  const notes = files.filter((file) => path.dirname(file) === directory && file.endsWith('.md'));
  if (!notes.length) throw new Error('No source paper notes found');
  const assets = files.filter((file) => /\.(?:png|jpe?g|webp|gif|svg)$/i.test(file)).map((file) => {
    const relative = posix(path.relative(directory, file));
    if (!relative.startsWith('paper_figure_attachments/')) throw new Error('Unexpected image location');
    return { file, relative, output: relative.replace(/^paper_figure_attachments\//, 'images/') };
  });
  const paperNotes = [];
  const papers = [];
  for (const file of notes) {
    const bytes = await fs.readFile(file);
    const { data, content } = parseFrontMatter(bytes.toString('utf8'));
    const slug = path.basename(file, '.md').replace(/^@/, '');
    if (!/^[a-z\d][a-z\d_-]*$/i.test(slug)) throw new Error('Unsupported paper slug');
    const context = { assets, used: new Set(), issues: [] };
    const values = {};
    for (const [name, aliases] of Object.entries(FIELD_NAMES)) {
      const explicit = data[name === 'summary' ? 'oneSentence' : name];
      const candidate = (Array.isArray(explicit) ? explicit.join('\n') : explicit) || field(content, aliases);
      values[name] = hasContent(candidate || '') ? normalizeMarkdown(candidate, context) : '';
    }
    const title = token(data.title) || slug;
    let body = normalizeMarkdown(content, context);
    if (body.startsWith('# ' + title + '\n')) body = body.slice(title.length + 3).trim();
    body = removeEmptySections(body);
    if (!hasContent(body.replace(/^## 引用信息\n[\s\S]*?(?=^##\s|(?![\s\S]))/gm, ''))) body = '';
    const attached = assets.filter((asset) => asset.relative.startsWith(`paper_figure_attachments/fig_${slug}/`));
    const extra = attached.filter((asset) => !context.used.has(asset.relative)).sort((a, b) => a.relative.localeCompare(b.relative, 'en', { numeric: true }));
    if (extra.length) {
      body += '\n\n## 附图\n\n' + extra.map((asset) => `![${path.posix.basename(asset.relative)}](../${asset.output})`).join('\n\n');
      for (const asset of extra) context.used.add(asset.relative);
    }
    const status = tokens(data.status, true);
    const stage = readingStage(data.readingStage, status);
    const doi = token(data.doi || data.DOI).replace(/^https?:\/\/doi\.org\//i, '');
    const paperUrl = publicUrl(data.paperUrl || data.url || data.paperURL || data.paperLink)
      || (/^10\.\d{4,9}\/\S+$/.test(doi) ? publicUrl('https://doi.org/' + doi) : '');
    const yearMatch = String(data.year || '').match(/\b\d{4}\b/);
    const tags = tokens(data.tags, true);
    const topics = tokens(data.topics).length ? tokens(data.topics) : tags.filter((item) => !STAGES.has(item) && !status.includes(item));
    const venue = token(data.venueTag || data.publicationTitle || data.venue);
    const issues = [...new Map(context.issues.map((issue) => [JSON.stringify(issue), issue])).values()];
    papers.push({ slug, title, year: yearMatch ? Number(yearMatch[0]) : null, venue,
      publicationTitle: token(data.publicationTitle || data.venue), topics, stage, status,
      ...values, body, paperUrl, authors: tokens(data.authors), tags,
      images: assets.filter((asset) => context.used.has(asset.relative)).map((asset) => ({ url: '../' + asset.output, alt: path.posix.basename(asset.relative) })),
      sourcePath: `${NOTE_DIRECTORY}/${path.basename(file)}`, unresolvedAssets: issues,
    });
    paperNotes.push({ file: `${NOTE_DIRECTORY}/${path.basename(file)}`, sha256: sha256(bytes) });
  }
  if (new Set(papers.map((paper) => paper.slug)).size !== papers.length) throw new Error('Duplicate paper slug');
  papers.sort((a, b) => (b.year || 0) - (a.year || 0) || a.title.localeCompare(b.title, 'zh-CN'));
  const provenanceAssets = [];
  for (const asset of assets) {
    const bytes = await fs.readFile(asset.file);
    provenanceAssets.push({ source: `${NOTE_DIRECTORY}/${asset.relative}`, file: asset.output, sha256: sha256(bytes) });
    const destination = path.join(output, asset.output);
    if (check) {
      if (!(await fs.readFile(destination)).equals(bytes)) throw new Error('Imported image differs: ' + asset.output);
    } else {
      await fs.mkdir(path.dirname(destination), { recursive: true });
      await fs.writeFile(destination, bytes);
    }
  }
  const data = { source: { repository: REPOSITORY, commit, noteDirectory: NOTE_DIRECTORY,
    notes: paperNotes, assets: provenanceAssets,
    transformations: ['Normalize front matter and Obsidian syntax; preserve original reading status.',
      'Remove private application/file links while retaining annotation page labels.',
      'Allow only HTTP(S), anchors and migrated image links; escape raw HTML.',
      'Remove empty template sections; no missing scientific content is invented.',
      'Unresolved image placeholders are not matched by guesswork; available unreferenced paper images appear in an appendix.'],
  }, papers };
  const json = JSON.stringify(data, null, 2) + '\n';
  if (check) {
    if (await fs.readFile(path.join(output, 'papers.json'), 'utf8') !== json) throw new Error('Imported paper data is stale');
  } else {
    await fs.mkdir(output, { recursive: true });
    await fs.writeFile(path.join(output, 'papers.json'), json);
  }
  return data;
}

async function main() {
  const args = process.argv.slice(2);
  const get = (name) => args[args.indexOf(name) + 1];
  const source = args[0];
  if (!source || source.startsWith('--') || !args.includes('--commit')) {
    throw new Error('Usage: node scripts/import-paper-map.mjs <source-checkout> --commit <sha> [--out content/paper-map] [--check]');
  }
  const result = await importPaperMap({ source, commit: get('--commit'), output: args.includes('--out') ? get('--out') : 'content/paper-map', check: args.includes('--check') });
  console.log(`${args.includes('--check') ? 'Checked' : 'Imported'} ${result.papers.length} paper notes and ${result.source.assets.length} images.`);
  for (const paper of result.papers) for (const issue of paper.unresolvedAssets) console.log(`${paper.slug}: ${issue.kind}: ${issue.target}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main().catch((error) => { console.error(error.message); process.exitCode = 1; });
}
