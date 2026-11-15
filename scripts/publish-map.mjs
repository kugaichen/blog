import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { execFileSync } from 'node:child_process';
import { readObsidianMap, checkRemovals } from './import-paper-map.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const REPOSITORY = 'kugaichen/blog';
const TARGETS = ['content/paper-map/papers.json', 'dist/papers/index.html', 'dist/papers/manifest.json'];
const GUARDS = [...TARGETS, 'content/paper-map/reading-links.json', 'scripts', 'package.json', 'package-lock.json', 'dist/paper-map.css', 'dist/paper-map.js'];
const json = value => JSON.stringify(value, null, 2) + '\n';

function run(command, args, cwd = ROOT, quiet = false) {
  try {
    const output = execFileSync(command, args, { cwd, encoding: 'utf8', windowsHide: true, maxBuffer: 8 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] });
    if (!quiet && output.trim()) console.log(output.trim());
    return output.trim();
  } catch (error) {
    throw new Error(`${command} failed: ${(error.stderr || error.stdout || error.message).toString().trim()}`);
  }
}
const git = (args, cwd = ROOT, quiet = true) => run('git', args, cwd, quiet);

export function hasOwnedChanges(directory, paths) {
  // Compare content rather than porcelain stat-cache hints (LF/CRLF rebuilds on Windows).
  return Boolean(git(['diff', '--name-only', '--', ...paths], directory)
    || git(['diff', '--cached', '--name-only', '--', ...paths], directory)
    || git(['ls-files', '--others', '--exclude-standard', '--', ...paths], directory));
}

export function mapDiff(previous, next) {
  const old = new Map(previous.papers.map(p => [p.slug, p]));
  const current = new Map(next.papers.map(p => [p.slug, p]));
  // Source metadata changes are reported separately from visible text changes.
  const fields = ['title', 'year', 'venue', 'topics', 'stage', 'status', 'summary', 'pros', 'cons', 'thoughts', 'paperUrl', 'authors', 'tags'];
  return {
    added: [...current.keys()].filter(key => !old.has(key)),
    removed: [...old.keys()].filter(key => !current.has(key)),
    changed: [...current.keys()].filter(key => old.has(key)).map(slug => ({ slug,
      fields: fields.filter(field => JSON.stringify(old.get(slug)[field]) !== JSON.stringify(current.get(slug)[field]))
    })).filter(item => item.fields.length),
  };
}

export async function removeOwnedTemporary(directory, parent) {
  const resolvedParent = await fs.realpath(parent);
  const resolved = await fs.realpath(directory);
  if (path.dirname(resolved) !== resolvedParent || !path.basename(resolved).startsWith('job-')) {
    throw new Error('Refusing to remove a directory outside the owned temporary workspace');
  }
  await fs.rm(resolved, { recursive: true });
}

export async function waitForDeployment(commit, options = {}) {
  const log = options.log || console.log;
  const query = options.query || (() => {
    // gh 2.39 does not support `run list --commit`; the REST filter works there too.
    const result = JSON.parse(run('gh', ['api', '--method', 'GET', `repos/${REPOSITORY}/actions/workflows/deploy-pages.yml/runs`, '-f', `head_sha=${commit}`, '-f', 'per_page=10'], ROOT, true));
    return result.workflow_runs.map(item => ({ databaseId: item.id, headSha: item.head_sha, status: item.status, conclusion: item.conclusion, url: item.html_url }));
  });
  const delay = options.delay || (ms => new Promise(resolve => setTimeout(resolve, ms)));
  let previous = '';
  for (let attempt = 0; attempt < (options.attempts || 24); attempt++) {
    const runs = await query();
    const latest = runs.filter(run => run.headSha === commit).sort((a, b) => b.databaseId - a.databaseId)[0];
    const status = latest ? `${latest.status} ${latest.conclusion || ''}` : 'waiting for workflow';
    if (status !== previous) { log('GitHub Pages: ' + status); previous = status; }
    if (latest?.status === 'completed') {
      if (latest.conclusion !== 'success') throw new Error(`Commit pushed, but deployment ${latest.conclusion}: ${latest.url}`);
      log('Published: https://kugaichen.github.io/blog/papers/');
      return latest;
    }
    await delay(20000);
  }
  throw new Error(`Commit ${commit} was pushed; deployment is still pending. Check GitHub Actions before retrying.`);
}

async function publish({ preview }) {
  const configPath = path.join(ROOT, '.map-sync.local.json');
  const config = JSON.parse(await fs.readFile(configPath, 'utf8').catch(() => { throw new Error('Missing .map-sync.local.json; copy .map-sync.example.json and set papersDirectory.'); }));
  if (!config.papersDirectory || !path.isAbsolute(config.papersDirectory)) throw new Error('papersDirectory must be an absolute local path');
  const source = await fs.realpath(config.papersDirectory);
  const tempRoot = path.join(ROOT, '.map-sync-tmp');
  await fs.mkdir(tempRoot, { recursive: true });
  const lockPath = path.join(tempRoot, 'running.lock');
  const lock = await fs.open(lockPath, 'wx').catch(() => { throw new Error('Another Map sync may be running. If a previous process crashed, verify it has stopped before removing .map-sync-tmp/running.lock.'); });
  await lock.writeFile(json({ pid: process.pid }));
  let workspace;
  try {
    const previous = JSON.parse(await fs.readFile(path.join(ROOT, TARGETS[0]), 'utf8'));
    const { data, selection } = await readObsidianMap(source);
    checkRemovals(previous, data, selection);
    const changes = mapDiff(previous, data);
    console.log(`Map: ${data.papers.length} public notes; +${changes.added.length}, ~${changes.changed.length}, -${changes.removed.length}`);
    for (const slug of changes.added) console.log('  + ' + slug);
    for (const item of changes.changed) console.log('  ~ ' + item.slug + ': ' + item.fields.join(', '));
    for (const slug of changes.removed) console.log('  - ' + slug);
    const nextJson = json(data);
    if (preview === false) {
      if (git(['branch', '--show-current']) !== 'main') throw new Error('Publish Map from the main branch');
      const remote = git(['remote', 'get-url', 'origin']);
      if (!/^https:\/\/github\.com\/kugaichen\/blog(?:\.git)?$|^git@github\.com:kugaichen\/blog(?:\.git)?$/.test(remote)) throw new Error('Unexpected origin; only kugaichen/blog is allowed');
      if (hasOwnedChanges(ROOT, GUARDS)) throw new Error('Map data or its build scripts have uncommitted edits. Review and commit those edits before publishing.');
      git(['fetch', 'origin']);
      if (git(['rev-parse', 'HEAD']) !== git(['rev-parse', 'origin/main'])) throw new Error('Local main and origin/main differ. Synchronize the repository before publishing.');
      run('gh', ['run', 'list', '--repo', REPOSITORY, '--limit', '1', '--json', 'databaseId'], ROOT, true);
      if (nextJson === json(previous)) { console.log('No public changes; nothing to commit or publish.'); return; }
    }
    const base = git(['rev-parse', 'HEAD']);
    workspace = await fs.mkdtemp(path.join(tempRoot, 'job-'));
    git(['clone', '--quiet', '--no-hardlinks', ROOT, workspace]);
    if (git(['rev-parse', 'HEAD'], workspace) !== base) throw new Error('Local HEAD changed during preparation; retry after repository work finishes');
    if (preview) {
      // Preview the current implementation, including reviewed-but-uncommitted setup changes.
      for (const item of ['scripts', 'package.json', 'package-lock.json']) await fs.cp(path.join(ROOT, item), path.join(workspace, item), { recursive: true });
    }
    // Reuse installed dependencies; no new dependency or install script runs during publication.
    await fs.cp(path.join(ROOT, 'node_modules'), path.join(workspace, 'node_modules'), { recursive: true });
    await fs.writeFile(path.join(workspace, TARGETS[0]), nextJson);
    run(process.execPath, ['scripts/build-content.mjs'], workspace);
    run(process.execPath, ['scripts/build-content.mjs', '--check'], workspace);
    run(process.execPath, ['--test', 'scripts/import-paper-map.test.mjs', 'scripts/paper-map.test.mjs', 'scripts/map-sync.test.mjs'], workspace);
    if (preview) {
      const destination = path.join(tempRoot, 'preview');
      await fs.mkdir(path.join(destination, 'papers'), { recursive: true });
      const html = (await fs.readFile(path.join(workspace, 'dist/papers/index.html'), 'utf8'))
        .replaceAll('href="../notes/"', 'href="https://kugaichen.github.io/blog/notes/"')
        .replaceAll('href="../#series"', 'href="https://kugaichen.github.io/blog/#series"')
        .replaceAll('href="../"', 'href="https://kugaichen.github.io/blog/"');
      await fs.writeFile(path.join(destination, 'papers/index.html'), html);
      for (const item of ['styles.css', 'article.css', 'paper-map.css', 'paper-map.js']) await fs.copyFile(path.join(workspace, 'dist', item), path.join(destination, item));
      await fs.writeFile(path.join(destination, 'changes.json'), json(changes));
      console.log('Preview: ' + path.join(destination, 'papers/index.html'));
      console.log('Preview only: Obsidian, tracked Map data, Git index and remote unchanged.');
      return;
    }
    const changed = git(['diff', '--name-only'], workspace).split('\n').filter(Boolean);
    if (changed.some(file => !TARGETS.includes(file))) throw new Error('Build changed files outside Map; update and commit the regular site build first');
    git(['remote', 'set-url', 'origin', git(['remote', 'get-url', 'origin'])], workspace);
    for (const key of ['user.name', 'user.email']) git(['config', key, git(['config', key])], workspace);
    git(['add', '--', ...TARGETS], workspace);
    git(['diff', '--cached', '--check'], workspace);
    git(['commit', '-m', 'Update paper map from Obsidian'], workspace);
    const commit = git(['rev-parse', 'HEAD'], workspace);
    git(['push', 'origin', 'HEAD:main'], workspace);
    console.log('Pushed blog Map commit: ' + commit);
    // Refresh only by fast-forwarding this exact commit, preserving unrelated working edits.
    git(['fetch', 'origin']);
    if (git(['rev-parse', 'HEAD']) === base && !hasOwnedChanges(ROOT, TARGETS)) {
      git(['merge', '--ff-only', commit]);
    } else console.log('Remote updated; local working changes preserved. Synchronize local main manually before the next publication.');
    await waitForDeployment(commit);
  } finally {
    try { if (workspace) await removeOwnedTemporary(workspace, tempRoot); }
    finally { await lock.close(); await fs.unlink(lockPath); }
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const args = process.argv.slice(2);
  if (args.length !== 1 || !['--preview', '--publish'].includes(args[0])) {
    console.error('Usage: node scripts/publish-map.mjs --preview | --publish');
    process.exitCode = 1;
  } else publish({ preview: args[0] === '--preview' }).catch(error => { console.error(error.message); process.exitCode = 1; });
}
