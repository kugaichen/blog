# Paper map data

The current workflow reads explicitly selected Obsidian notes and publishes only this blog. See [the content workflow](../../CONTENT_WORKFLOW.md#update-the-paper-reading-map) for setup and the two Windows launchers.

- `papers.json` is generated. Edit the source Obsidian notes, not this file.
- `source.kind: obsidian` identifies the direct format. `source.notes` records note filenames and SHA-256 hashes of the public record projections; it contains no absolute vault path or dependency on the old repository commit.
- Only notes with `mapPublish: true` are included. Metadata and `oneSentence/pros/cons/thoughts` are preserved through public-link/markup normalization. Full annotation bodies and attachment collections are not exported.
- `reading-links.json` is maintained separately for organized Notes articles or other public reading notes. Synchronization never overwrites it, including when a paper is temporarily hidden.
- `images/` contains historical assets from the initial repository import. Direct synchronization does not copy new raw annotation images or publish automatic raw-note pages.

The initial source was `kugaichen/paper-reading-map` at `d2d140185906e25bf013759b143f8364f8b1cde9`. The legacy importer is retained for historical reproduction; routine publication no longer reads or pushes that repository and does not deploy to Vercel.
