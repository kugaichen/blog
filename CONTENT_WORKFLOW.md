# Content workflow

The site treats Markdown files as the source of truth. Generated HTML remains in `dist/` so the existing static hosting setup continues to work.

## Create a post inside the repository

Create `content/posts/<slug>/index.md` with this front matter:

```yaml
---
title: Your article title
date: 2026-09-21
series: Chip Design
slug: your-article-slug
description: A concise sentence used on the homepage and in metadata.
author: Kugai Chen
language: zh-CN
---
```

`series` must be exactly one of:

- `Paper Reading`
- `Chip Design`
- `Inspiration`

Keep local images inside the same post directory and reference them with relative Markdown paths.

For animations, keep local videos and posters in the post's `media/` directory and reference them with HTML `video`/`source` tags. The builder copies these assets together with Markdown and inline HTML images.

Article images use the shared `scripts/article-image-viewer.mjs` component: click to open a page-level viewer, zoom and pan, browse adjacent images, and close with Escape. Mobile supports pinch zoom. Keep figure/note layouts consistent; use the viewer for detailed figures instead of per-figure full-width overrides. Original image links remain available without JavaScript. Run `node --test scripts/article-assets.test.mjs` after media changes, and verify viewer focus, scroll restoration and touch gestures in the browser after interaction changes.

## Import an existing local Markdown file

```powershell
npm run import:post -- "G:\path\article.md" --series "Chip Design" --slug "article-slug" --description "Short homepage summary"
```

The importer copies the Markdown file and every relative image it references, adds front matter, rebuilds the article page, and refreshes the homepage Series and Connectionism lists.

Optional flags are `--title`, `--date`, `--author`, and `--language`.

## Build and verify

```powershell
npm run build
npm run build:check
```

`npm run build` generates article pages under `dist/blog/`, copies referenced images, updates the generated regions in `dist/index.html`, and builds the paper map under `dist/papers/`. `npm run build:check` fails when committed output is stale.

The homepage places Series before Latest notes. Series counts and links use all posts; Latest notes shows the three most recent posts by the existing `date` metadata.

The Notes navigation opens `dist/notes/index.html`, a full date-ordered article archive. New older articles remain discoverable without expanding the homepage list.

## Update the paper reading map

The map uses a local snapshot from [paper-reading-map](https://github.com/kugaichen/paper-reading-map), not a live iframe or a runtime API. Its source is `content/paper-map/papers.json` with images in `content/paper-map/images/`. The snapshot records the upstream commit and source file hashes. Normal site builds need no upstream checkout or network access.

To refresh it, obtain the intended upstream checkout, then run:

```powershell
npm run import:map -- "<path-to-paper-reading-map-checkout>" --commit "<upstream-commit-sha>"
npm run build
npm run build:check
```

The importer reads `obsidian/001_Paper_note_in`, retains the original reading text and status, converts Obsidian image references, and removes private app/file links and empty template sections. Missing assets are reported and recorded in `unresolvedAssets`; they are not invented. An `AI读` status is retained and grouped under `粗读` for browsing. Existing images with unresolved annotation placeholders are kept in an appendix without guessing their correspondence.

Review `content/paper-map/` and generated `dist/papers/` after each import. The importer replaces the snapshot, so make lasting note edits in the upstream notes before importing again. The public map shows the summary, pros, cons and thoughts; raw Zotero annotations and their images remain in the source snapshot and are not published as automatic note pages.

Add a `slug: URL` entry to `content/paper-map/reading-links.json` only when an actual organized reading note exists. Reading stage alone does not create a reading link. This file is separate from the imported snapshot, so refreshing upstream data does not overwrite curated links. The map does not add records to the homepage article list or Series.

After building, run `node --test scripts/import-paper-map.test.mjs scripts/paper-map.test.mjs` to check import integrity, curated reading links, public-page boundaries and the homepage list. To verify an import is reproducible without writing files, repeat the import command with `--check`.

## Commit and publish

```powershell
git add content scripts dist package.json package-lock.json CONTENT_WORKFLOW.md .github/workflows/deploy-pages.yml
git commit -m "Add article"
git push origin main
```

Pushing `main` triggers `.github/workflows/deploy-pages.yml`. GitHub Actions installs dependencies, rebuilds the Markdown content, verifies the generated files, and deploys `dist/` to:

```text
https://kugaichen.github.io/blog/
```

The deployment normally completes within a few minutes. Check the repository's **Actions** tab if the website does not update. The existing Sites project remains separate and is not updated by this GitHub workflow.
