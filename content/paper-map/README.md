# Paper map source

This directory contains the nine paper notes and nine figure images imported from
[kugaichen/paper-reading-map](https://github.com/kugaichen/paper-reading-map) at
commit `d2d140185906e25bf013759b143f8364f8b1cde9`.

`papers.json` records the repository, commit, repository-relative source filenames,
and SHA-256 hashes for every source note and image. Figures are copied unchanged.
No local absolute paths or private application links are published.

## Public presentation

The map presents the original summary, pros, cons and thoughts in its list. Raw
Zotero exports and figure files are retained here for provenance but do not become
public detail pages. `reading-links.json` explicitly lists organized reading notes:
only these entries receive a reading link. Currently this is the original MCCS
Zhihu note. A reading-stage label is not evidence of an organized note page.

## Reproduce the import

From this blog repository, with its existing dependencies installed:

```powershell
node scripts/import-paper-map.mjs output/map-integration/upstream --commit d2d140185906e25bf013759b143f8364f8b1cde9
node scripts/import-paper-map.mjs output/map-integration/upstream --commit d2d140185906e25bf013759b143f8364f8b1cde9 --check
node --test scripts/import-paper-map.test.mjs
```

The first positional argument is the upstream repository checkout or extracted
snapshot. `--out` can select another output directory. `--check` compares generated
JSON and all copied images without writing files. The importer uses Node built-ins
and the blog's existing `marked` dependency; it executes no source code from the
upstream repository.

Tests always validate the committed data, image hashes, metadata and URL filtering.
Source-to-output comparisons require the snapshot above, or another checkout named
by `PAPER_MAP_SOURCE`; those three tests explicitly skip when it is unavailable.

## Data preservation and limits

- Original summaries, pros, cons, thoughts, annotations and reading status are
  retained. Metadata such as topic phrases and author names remain intact.
- Obsidian syntax is normalized for Markdown. Private file/Zotero/Obsidian link
  targets are removed while readable annotation page labels remain.
- Only HTTP(S), document anchors and verified migrated image targets are allowed
  as links. Raw HTML is escaped.
- Empty template headings, blank bullets and numbered placeholder bullets are
  omitted. The DeepSeek entry has no authored reading notes in this snapshot, so
  its body and summary fields are empty; its original `已精读` status is retained.
- `BBQ2024Hugo.canvas` and `Occamy2025.canvas` are referenced but absent from the
  upstream snapshot. Their names remain plain text and appear in `unresolvedAssets`.
- MCCS contains four literal `annotation.imageRelativePath` placeholders. The four
  available images are preserved under an appendix, with original filenames as
  their alt text. No correspondence between images and placeholders is inferred.
- Missing paper URLs or venue values remain empty. No new paper records are added.

The `body`, `summary`, `pros`, `cons` and `thoughts` fields contain Markdown.
`authors`, `topics`, `status` and `tags` are arrays; `year` is a number or `null`.
Figure URLs retain their imported `../images/...` representation in the snapshot;
the current public map does not render or publish this raw-note body.
