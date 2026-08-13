import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';

const root = process.cwd();
const workspaceFolders = ['apps', 'packages'];
const dependencySections = [
  'dependencies',
  'devDependencies',
  'optionalDependencies',
  'peerDependencies',
];

const readManifest = (path) => {
  try {
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch (error) {
    throw new Error(`Unable to parse ${relative(root, path)}: ${error.message}`, { cause: error });
  }
};

const manifestPaths = workspaceFolders.flatMap((folder) => {
  const directory = join(root, folder);
  return readdirSync(directory, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => join(directory, entry.name, 'package.json'))
    .filter(existsSync);
});

const manifests = manifestPaths.map((path) => ({ path, manifest: readManifest(path) }));
const packages = new Map();

for (const { manifest, path } of manifests) {
  if (typeof manifest.name !== 'string' || manifest.name.length === 0)
    throw new Error(`${relative(root, path)} must declare a package name`);
  if (packages.has(manifest.name))
    throw new Error(`Duplicate workspace package name: ${manifest.name}`);
  packages.set(manifest.name, { dependencies: new Set(), path });
}

for (const { manifest } of manifests) {
  const packageNode = packages.get(manifest.name);
  for (const section of dependencySections) {
    for (const [name, version] of Object.entries(manifest[section] ?? {})) {
      if (typeof version !== 'string' || !version.startsWith('workspace:')) continue;
      if (!packages.has(name))
        throw new Error(`${manifest.name} references missing workspace package ${name}`);
      packageNode.dependencies.add(name);
    }
  }
}

const state = new Map();
const stack = [];

const visit = (name) => {
  const status = state.get(name) ?? 'unvisited';
  if (status === 'visiting') {
    const cycleStart = stack.indexOf(name);
    const cycle = [...stack.slice(cycleStart), name];
    throw new Error(`Workspace dependency cycle: ${cycle.join(' -> ')}`);
  }
  if (status === 'visited') return;

  state.set(name, 'visiting');
  stack.push(name);
  for (const dependency of [...packages.get(name).dependencies].sort()) visit(dependency);
  stack.pop();
  state.set(name, 'visited');
};

for (const name of [...packages.keys()].sort()) visit(name);

console.log('Workspace dependency graph is acyclic:');
for (const name of [...packages.keys()].sort()) {
  const dependencies = [...packages.get(name).dependencies].sort();
  console.log(`  ${name} -> ${dependencies.length === 0 ? '(leaf)' : dependencies.join(', ')}`);
}
