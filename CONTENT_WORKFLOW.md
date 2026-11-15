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

Obsidian is the editing source. Only this blog is published; the previous Map repository and Vercel site are not used by the new workflow.

### One-time local configuration

Copy `.map-sync.example.json` to `.map-sync.local.json` and set `papersDirectory` to the absolute directory containing the paper Markdown files. This configuration is ignored by Git. Use the existing Node.js, Git and GitHub CLI installation/login; run `npm ci` when setting up a new checkout. No token belongs in the configuration.

Use an unquoted boolean in each note's front matter:

```yaml
mapPublish: true
```

New or unmarked notes stay private. Set `false` to explicitly remove an existing entry. A previously published note that disappears or loses its flag stops the sync instead of silently disappearing from the website. If a Zotero re-import replaces front matter, restore the intended flag before publishing. All-false selections stop rather than empty the entire Map.

Keep writing `oneSentence::`, `pros::`, `cons::` and `thoughts::` in Obsidian. Existing nonempty YAML versions of these fields take precedence; avoid keeping conflicting versions in both places. Blank fields are allowed. This process does not generate or rewrite summaries.

### Daily operation

- Double-click `publish-map.bat` to sync, validate, commit only Map outputs, push `main` and wait for the matching GitHub Pages deployment.
- Double-click `preview-map.bat` to inspect a local preview without changing the source notes, Git index, tracked Map files or remote.
- Terminal equivalents are `npm run map:publish` and `npm run map:preview`.

The script prints added, changed and removed identifiers. No public changes means no commit. Only selected metadata and the four public fields enter `content/paper-map/papers.json`; full Zotero annotations, local paths and attachments are not exported. Hashes cover public projections, so editing private annotations does not trigger publication.

A temporary Git clone builds from committed `main`, preserving unrelated working changes and staged files. Publication stops for uncommitted Map/build-script edits or a local/remote branch mismatch. It checks the expected blog remote, allows no force push, and uses an exclusive local run lock. If interrupted, check that the process has stopped before removing `.map-sync-tmp/running.lock`. Temporary job directories are removed only after verifying their location.

After a successful push, the exact commit is fast-forwarded into the original checkout when safe. If local work changed meanwhile, it is preserved and the script explains that manual synchronization is needed. Deployment failure or timeout is reported separately from a successful push; inspect Actions before retrying. The local machine must be running and online when publishing.

`content/paper-map/reading-links.json` independently maps paper identifiers to organized notes. It is never overwritten by synchronization; mappings for hidden papers remain available if republished. Raw notes never acquire a reading link from their reading-stage label alone. Map changes do not create or rewrite full Notes articles.

### Tests and historical imports

Run `node --test scripts/import-paper-map.test.mjs scripts/paper-map.test.mjs scripts/map-sync.test.mjs` after building. Tests use generated fixtures and actual record counts, so adding papers does not require changing fixed sample assertions.

The old `npm run import:map -- <source-checkout> --commit <source-sha>` command remains available for deliberate historical imports. It includes the old full-note format and is not part of one-click publication. Do not use it for the daily Obsidian workflow.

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
