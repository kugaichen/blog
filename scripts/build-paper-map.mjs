import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { renderMapPage } from "./paper-map-template.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const INPUT = path.join(ROOT, "content/paper-map");
const OUTPUT = path.join(ROOT, "dist/papers");
export async function buildPaperMap({ check = false } = {}) {
  const { source, papers } = JSON.parse(await fs.readFile(path.join(INPUT, "papers.json"), "utf8"));
  const readingLinks = JSON.parse(await fs.readFile(path.join(INPUT, "reading-links.json"), "utf8"));
  const slugs = new Set();
  for (const paper of papers) {
    if (!/^[a-zA-Z0-9_-]+$/.test(paper.slug) || slugs.has(paper.slug)) throw new Error("Invalid or duplicate map slug");
    slugs.add(paper.slug);
  }
  for (const [slug, value] of Object.entries(readingLinks)) {
    const url = new URL(value);
    if (!/^[a-zA-Z0-9_-]+$/.test(slug) || !["http:", "https:"].includes(url.protocol) || url.username || url.password) {
      throw new Error(`Invalid curated reading link: ${slug}`);
    }
  }
  const written = [];
  async function write(relative, value) {
    const destination = path.resolve(OUTPUT, relative);
    if (!destination.startsWith(OUTPUT + path.sep)) throw new Error("Map output escapes its directory");
    const bytes = Buffer.isBuffer(value) ? value : Buffer.from(value);
    if (check) {
      const current = await fs.readFile(destination).catch(() => null);
      if (!current?.equals(bytes)) throw new Error(`Generated map file is stale: ${relative}`);
    } else {
      await fs.mkdir(path.dirname(destination), { recursive: true });
      await fs.writeFile(destination, bytes);
    }
    written.push(relative.replaceAll("\\", "/"));
  }
  // Only curated reading links become public entries; raw exports remain source data.
  await write("index.html", renderMapPage({
    papers: papers.map((paper) => ({ ...paper, readingUrl: readingLinks[paper.slug] || "" })), source,
  }));
  const previous = JSON.parse(await fs.readFile(path.join(OUTPUT, "manifest.json"), "utf8").catch(() => "[]"));
  for (const relative of previous.filter((file) => !written.includes(file))) {
    const stale = path.resolve(OUTPUT, relative);
    if (!stale.startsWith(OUTPUT + path.sep) || !/\.(html|png|webp|jpe?g|gif|avif)$/i.test(stale)) throw new Error("Invalid map manifest path");
    if (check) {
      if (await fs.stat(stale).catch(() => null)) throw new Error(`Stale removed map asset: ${relative}`);
    } else await fs.unlink(stale).catch((error) => { if (error.code !== "ENOENT") throw error; });
  }
  await write("manifest.json", JSON.stringify(written.sort(), null, 2) + "\n");
  console.log(`${check ? "Checked" : "Built"} paper map: ${papers.length} notes.`);
}
