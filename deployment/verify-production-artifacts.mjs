import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { URL, fileURLToPath } from 'node:url';
import path from 'node:path';

import { createServer } from 'vite';

const workspaceRoot = fileURLToPath(new URL('../', import.meta.url));
const webArtifactDirectory = path.join(workspaceRoot, 'apps', 'web', 'dist');
const serverArtifactPath = path.join(workspaceRoot, 'deployment', 'dist', 'server', 'server.mjs');
const taxonomyPath = path.join(workspaceRoot, 'packages', 'science-data', 'taxonomy', 'taxa.json');
const nginxConfigPath = path.join(workspaceRoot, 'deployment', 'nginx.conf');

async function filesIn(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = await Promise.all(
    entries.map(async (entry) => {
      const entryPath = path.join(directory, entry.name);
      return entry.isDirectory() ? filesIn(entryPath) : [entryPath];
    }),
  );
  return files.flat();
}

async function compiledContentHash() {
  const server = await createServer({
    configFile: false,
    root: path.join(workspaceRoot, 'apps', 'server'),
    appType: 'custom',
    logLevel: 'error',
  });
  try {
    const content = await server.ssrLoadModule('@terrarium/game-content');
    assert.equal(typeof content.study01ContentHash, 'string');
    assert.notEqual(content.study01ContentHash.length, 0);
    return content.study01ContentHash;
  } finally {
    await server.close();
  }
}

const [contentHash, taxonomy, webFiles, serverArtifact, nginxConfig] = await Promise.all([
  compiledContentHash(),
  readFile(taxonomyPath, 'utf8').then(JSON.parse),
  filesIn(webArtifactDirectory),
  readFile(serverArtifactPath, 'utf8'),
  readFile(nginxConfigPath, 'utf8'),
]);
const webArtifact = (await Promise.all(webFiles.map((file) => readFile(file, 'utf8')))).join('\n');

assert.equal(
  webArtifact.split(contentHash).length - 1,
  1,
  'the web artifact must embed exactly the public compiled content hash',
);
assert.ok(
  !webArtifact.includes('packages/science-data'),
  'the web artifact must not include science source paths',
);
assert.ok(
  !webArtifact.includes('packages/game-content/src'),
  'the web artifact must not include game-content source paths',
);

for (const taxon of taxonomy.taxa) {
  for (const forbiddenValue of [taxon.id, taxon.acceptedScientificName]) {
    assert.ok(
      !webArtifact.includes(forbiddenValue),
      `the web artifact must not include raw taxonomy ${forbiddenValue}`,
    );
  }
}

for (const group of taxonomy.functionalGroups) {
  for (const forbiddenValue of [group.id, group.internalLabel]) {
    assert.ok(
      !webArtifact.includes(forbiddenValue),
      `the web artifact must not include raw functional-group data ${forbiddenValue}`,
    );
  }
}

assert.ok(serverArtifact.length > 0, 'the Node server artifact must be non-empty');
assert.ok(
  !/from ['"]@terrarium\//u.test(serverArtifact),
  'the Node server artifact must not leave workspace imports unresolved',
);
assert.match(
  nginxConfig,
  /location \/colyseus\/ \{[\s\S]*?proxy_pass http:\/\/server:2567\/;/u,
  'the reverse proxy must remove the public /colyseus prefix for SDK reconnect HTTP and WebSocket traffic',
);

console.info(`Verified production artifacts for Study 01 content hash ${contentHash}.`);
