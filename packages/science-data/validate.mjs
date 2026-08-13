import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, extname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const packageRoot = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(packageRoot, '../..');
const canonicalIdPattern = /^[a-z][a-z0-9-]*(\.[a-z0-9-]+){2,}$/;
const gateStatuses = new Set(['APPROVED', 'HOLD', 'REJECTED']);
const playerVisibilities = new Set([
  'PUBLIC_SPECIES',
  'PUBLIC_FUNCTIONAL_GROUP',
  'RESEARCHER_ONLY',
  'HIDDEN',
]);
const gateSteps = ['taxonomy', 'geography', 'habitat', 'dietInteraction', 'gameplayAbstraction'];
const fail = (message) => {
  throw new Error(message);
};
const readText = (path) => readFileSync(resolve(repoRoot, path), 'utf8');
const readJson = (path) => {
  try {
    return JSON.parse(readText(path));
  } catch (error) {
    fail(`${path} is not valid JSON: ${error.message}`);
  }
};
const assertCanonicalId = (id, context) => {
  if (typeof id !== 'string' || id.length > 96 || !canonicalIdPattern.test(id))
    fail(`${context} is not a canonical kind.namespace.slug ID: ${id}`);
};
const uniqueMap = (records, label) => {
  const map = new Map();
  for (const record of records) {
    assertCanonicalId(record.id, `${label} id`);
    if (map.has(record.id)) fail(`duplicate ${label} id: ${record.id}`);
    map.set(record.id, record);
  }
  return map;
};
const requireRefs = (ids, map, context, { allowEmpty = false } = {}) => {
  if (!Array.isArray(ids) || (!allowEmpty && ids.length === 0))
    fail(`${context} has no references`);
  if (new Set(ids).size !== ids.length) fail(`${context} has duplicate references`);
  for (const id of ids) if (!map.has(id)) fail(`${context} references missing id: ${id}`);
};
const walkFiles = (path) => {
  const absolute = resolve(repoRoot, path);
  return readdirSync(absolute, { withFileTypes: true }).flatMap((entry) => {
    const child = `${path}/${entry.name}`;
    return entry.isDirectory() ? walkFiles(child) : [child];
  });
};

const sourcesData = readJson('packages/science-data/evidence/sources.json');
const claimsData = readJson('packages/science-data/evidence/claims.json');
const taxonomyData = readJson('packages/science-data/taxonomy/taxa.json');
const geographyData = readJson('packages/science-data/geography/geography.json');
const habitatData = readJson('packages/science-data/habitat/habitats.json');
const dietData = readJson('packages/science-data/diet/diet.json');
const interactionsData = readJson('packages/science-data/interactions/interactions.json');
const scienceIndex = readJson('packages/science-data/index.json');
for (const [label, data] of [
  ['science index', scienceIndex],
  ['sources', sourcesData],
  ['claims', claimsData],
  ['taxonomy', taxonomyData],
  ['geography', geographyData],
  ['habitat', habitatData],
  ['diet', dietData],
  ['interactions', interactionsData],
])
  if (data.schemaVersion !== 1) fail(`${label} schemaVersion must be 1`);
for (const path of Object.values(scienceIndex.files)) readJson(`packages/science-data/${path}`);
assertCanonicalId(geographyData.region.id, 'geography region id');

const sources = uniqueMap(sourcesData.sources, 'source');
const claims = uniqueMap(claimsData.claims, 'claim');
const taxa = uniqueMap(taxonomyData.taxa, 'taxon');
const functionalGroups = uniqueMap(taxonomyData.functionalGroups, 'functional group');
for (const id of functionalGroups.keys())
  if (taxa.has(id)) fail(`science subject ID is used by two kinds: ${id}`);
const scienceSubjects = new Map([...taxa, ...functionalGroups]);
const interactionModelNodes = uniqueMap(interactionsData.modelNodes, 'interaction model node');
for (const id of interactionModelNodes.keys())
  if (scienceSubjects.has(id)) fail(`interaction node ID collides with a science subject: ${id}`);
const interactionNodes = new Map([...scienceSubjects, ...interactionModelNodes]);

for (const source of sources.values()) {
  if (!source.id.startsWith('source.ref.'))
    fail(`source has non-canonical namespace: ${source.id}`);
  for (const field of ['citation', 'url', 'accessedAt', 'reviewedAt', 'notes'])
    if (!source[field]) fail(`source ${source.id} is missing ${field}`);
  if (!source.url.startsWith('https://')) fail(`source ${source.id} URL must use HTTPS`);
}

for (const claim of claims.values()) {
  if (!claim.id.startsWith('claim.science.'))
    fail(`claim has non-canonical namespace: ${claim.id}`);
  if (!scienceSubjects.has(claim.subjectId))
    fail(`claim ${claim.id} references unknown subject ${claim.subjectId}`);
  requireRefs(claim.sourceIds, sources, `claim ${claim.id}`);
  if (!['HIGH', 'MEDIUM', 'LOW'].includes(claim.confidence))
    fail(`claim ${claim.id} has invalid scientific confidence`);
  if (claim.confidence === 'LOW' && claim.playerFactEligible)
    fail(`LOW claim ${claim.id} cannot be player-fact eligible`);
  if (claim.evidenceLevel === 'SCIENCE_INFORMED_MODEL' && claim.playerFactEligible)
    fail(`model claim ${claim.id} cannot be player-fact eligible`);
}

const validateGate = (subject) => {
  const gate = subject.scienceGate;
  if (!gateStatuses.has(gate?.gateStatus)) fail(`${subject.id} has invalid gate status`);
  if (!playerVisibilities.has(gate.playerVisibility))
    fail(`${subject.id} has invalid player visibility`);
  for (const step of gateSteps)
    if (!gateStatuses.has(gate[step])) fail(`${subject.id} has invalid ${step} gate status`);
  requireRefs(gate.approvedClaimIds, claims, `${subject.id} approved claims`, { allowEmpty: true });
  requireRefs(gate.blockedClaimIds, claims, `${subject.id} blocked claims`, { allowEmpty: true });
  const allowedVisibilities = {
    APPROVED: new Set(['PUBLIC_SPECIES', 'PUBLIC_FUNCTIONAL_GROUP', 'RESEARCHER_ONLY']),
    HOLD: new Set(['PUBLIC_FUNCTIONAL_GROUP', 'RESEARCHER_ONLY', 'HIDDEN']),
    REJECTED: new Set(['RESEARCHER_ONLY', 'HIDDEN']),
  };
  if (!allowedVisibilities[gate.gateStatus].has(gate.playerVisibility))
    fail(`${subject.id} has invalid ${gate.gateStatus} + ${gate.playerVisibility} combination`);
  const stepStatuses = gateSteps.map((step) => gate[step]);
  if (stepStatuses.includes('REJECTED') && gate.gateStatus !== 'REJECTED')
    fail(`${subject.id} has a REJECTED gate step without a REJECTED overall gate`);
  if (gate.gateStatus === 'REJECTED' && !stepStatuses.includes('REJECTED'))
    fail(`${subject.id} is REJECTED without a rejected gate step`);
  if (gate.gateStatus === 'APPROVED' && stepStatuses.some((status) => status !== 'APPROVED'))
    fail(`${subject.id} is APPROVED while a gate step is not approved`);
  if (
    gate.gateStatus === 'HOLD' &&
    (stepStatuses.includes('REJECTED') || !stepStatuses.includes('HOLD'))
  )
    fail(`${subject.id} HOLD gate must contain at least one HOLD step and no rejected step`);
  if (gate.approvedClaimIds.some((id) => gate.blockedClaimIds.includes(id)))
    fail(`${subject.id} has a claim in both approved and blocked lists`);
  for (const id of [...gate.approvedClaimIds, ...gate.blockedClaimIds]) {
    const claim = claims.get(id);
    if (claim.subjectId !== subject.id)
      fail(`${subject.id} gate classifies claim owned by ${claim.subjectId}: ${id}`);
  }
  for (const id of gate.approvedClaimIds) {
    const claim = claims.get(id);
    if (
      !claim.playerFactEligible ||
      claim.confidence === 'LOW' ||
      claim.evidenceLevel !== 'SCIENTIFIC_FACT'
    )
      fail(`${subject.id} approves unsafe player claim ${id}`);
  }
  if (
    gate.gateStatus === 'REJECTED' &&
    !['RESEARCHER_ONLY', 'HIDDEN'].includes(gate.playerVisibility)
  )
    fail(`REJECTED subject ${subject.id} cannot be public`);
  if (
    gate.playerVisibility === 'PUBLIC_SPECIES' &&
    (subject.rank !== 'species' || gate.gateStatus !== 'APPROVED')
  )
    fail(`PUBLIC_SPECIES subject ${subject.id} must be an APPROVED species`);
  if (gate.playerVisibility === 'PUBLIC_FUNCTIONAL_GROUP' && subject.rank !== 'functional_group')
    fail(`PUBLIC_FUNCTIONAL_GROUP subject ${subject.id} must be a functional group`);
  if (gate.gateStatus === 'HOLD' && gate.playerVisibility === 'PUBLIC_FUNCTIONAL_GROUP') {
    if (subject.rank !== 'functional_group')
      fail(`public HOLD subject ${subject.id} must be a functional group`);
    if (gate.proxyPolicy?.allowedUse !== 'FUNCTIONAL_GROUP_PROXY_ONLY')
      fail(`public HOLD subject ${subject.id} is missing proxy policy`);
    for (const rule of ['SCIENTIFIC_NAME', 'SPECIES_LEVEL_FACT', 'LOW_CONFIDENCE_FACT'])
      if (!gate.proxyPolicy.prohibitedPresentation.includes(rule))
        fail(`public HOLD subject ${subject.id} does not prohibit ${rule}`);
  }
  if (!gate.decision) fail(`${subject.id} has no gate decision`);
};

const expectedTaxa = new Set([
  'taxon.jp.oryza-sativa',
  'taxon.jp.nephotettix-cincticeps',
  'taxon.jp.chironomus-kiiensis',
  'taxon.jp.pardosa-pseudoannulata',
  'taxon.jp.dryophytes-leopardus',
]);
if (taxa.size !== expectedTaxa.size || [...expectedTaxa].some((id) => !taxa.has(id)))
  fail('taxonomy must contain exactly the five reviewed candidate taxa');
if (functionalGroups.size !== 1 || !functionalGroups.has('taxon.jp-paddy.chironomid-guild'))
  fail('taxonomy must contain exactly the canonical paddy chironomid functional group');

for (const subject of scienceSubjects.values()) {
  requireRefs(subject.sourceIds, sources, `${subject.id} sources`);
  requireRefs(subject.claimIds, claims, `${subject.id} claims`);
  const ownedClaimIds = [...claims.values()]
    .filter((claim) => claim.subjectId === subject.id)
    .map((claim) => claim.id);
  if (
    subject.claimIds.length !== ownedClaimIds.length ||
    ownedClaimIds.some((id) => !subject.claimIds.includes(id))
  )
    fail(`${subject.id} claimIds must list every claim owned by that science subject exactly once`);
  validateGate(subject);
}
const heldCandidate = taxa.get('taxon.jp.chironomus-kiiensis');
if (
  heldCandidate.scienceGate.gateStatus !== 'HOLD' ||
  heldCandidate.scienceGate.playerVisibility !== 'RESEARCHER_ONLY'
)
  fail('the held chironomid species candidate must remain HOLD + RESEARCHER_ONLY');

const assertLayerCoverage = (records, key, label) => {
  const ids = new Set(records.map((record) => record[key]).filter(Boolean));
  for (const id of expectedTaxa) if (!ids.has(id)) fail(`${label} is missing ${id}`);
};
assertLayerCoverage(geographyData.records, 'taxonId', 'geography');
assertLayerCoverage(habitatData.habitats, 'taxonId', 'habitat');
assertLayerCoverage(dietData.records, 'consumerId', 'diet');
for (const [label, records] of [
  ['geography', geographyData.records],
  ['habitat', habitatData.habitats],
  ['diet', dietData.records],
  ['interaction', interactionsData.interactions],
]) {
  for (const record of records) {
    const context = `${label} ${record.id ?? record.taxonId ?? record.consumerId ?? record.functionalGroupId}`;
    requireRefs(record.claimIds, claims, context);
  }
}
const interactionIds = uniqueMap(interactionsData.interactions, 'interaction');
for (const interaction of interactionIds.values()) {
  if (!interactionNodes.has(interaction.actorId))
    fail(`${interaction.id} references missing actor ${interaction.actorId}`);
  if (!interactionNodes.has(interaction.targetId))
    fail(`${interaction.id} references missing target ${interaction.targetId}`);
}
for (const record of geographyData.records)
  if (!taxa.has(record.taxonId)) fail(`geography references missing taxon ${record.taxonId}`);
for (const record of habitatData.habitats) {
  const subjectId = record.taxonId ?? record.functionalGroupId;
  if (!scienceSubjects.has(subjectId)) fail(`habitat references missing subject ${subjectId}`);
}
for (const record of dietData.records)
  if (!taxa.has(record.consumerId)) fail(`diet references missing consumer ${record.consumerId}`);
if (interactionIds.size < 4) fail('Study 01 requires a minimal connected interaction set');

const manifest = readJson('packages/game-content/src/manifest.json');
const canonicalProductContract = {
  schemaVersion: 1,
  contentVersion: 'phase0.1',
  engineContractVersion: 1,
  studyId: 'study.jp-paddy.living-paddy',
  observationDays: 4,
  advanceCount: 3,
  interventionCapacityPerRolePerDay: 2,
  reconnectGraceSeconds: 120,
  roleBinding: 'LOCK_ON_FIRST_SELECTION',
  durableSaveResume: false,
};
for (const [field, expected] of Object.entries(canonicalProductContract))
  if (manifest[field] !== expected) fail(`game-content manifest ${field} must be ${expected}`);
if (JSON.stringify(manifest.observerRoles) !== JSON.stringify(['ENVIRONMENTAL', 'BIOLOGICAL']))
  fail('game-content manifest must bind exactly the ENVIRONMENTAL and BIOLOGICAL roles');
if (manifest.roster.length !== 5) fail('Study 01 must contain exactly five roster slots');

const expectedRoster = new Map([
  ['slot.jp-paddy.rice', 'organism.jp-paddy.rice'],
  ['slot.jp-paddy.leafhopper', 'organism.jp-paddy.leafhopper'],
  ['slot.jp-paddy.chironomid', 'organism.jp-paddy.chironomid-proxy'],
  ['slot.jp-paddy.spider', 'organism.jp-paddy.spider'],
  ['slot.jp-paddy.frog', 'organism.jp-paddy.frog'],
]);
const entityIds = new Set();
for (const rosterEntry of manifest.roster) {
  assertCanonicalId(rosterEntry.slotId, 'roster slot id');
  assertCanonicalId(rosterEntry.entityContentId, 'roster entity id');
  if (expectedRoster.get(rosterEntry.slotId) !== rosterEntry.entityContentId)
    fail(
      `unexpected Study 01 roster mapping: ${rosterEntry.slotId} -> ${rosterEntry.entityContentId}`,
    );
  const content = readJson(`packages/game-content/src/${rosterEntry.file}`);
  if (content.schemaVersion !== 1) fail(`${rosterEntry.file} schemaVersion must be 1`);
  if (content.contentId !== rosterEntry.entityContentId)
    fail(`${rosterEntry.file} does not match manifest content ID`);
  if (content.rosterSlotId !== rosterEntry.slotId)
    fail(`${content.contentId} does not match manifest slot ID`);
  if (entityIds.has(content.contentId)) fail(`duplicate gameplay entity id: ${content.contentId}`);
  entityIds.add(content.contentId);
  for (const obsoleteField of [
    'id',
    'rosterSlot',
    'contentStatus',
    'scientificName',
    'heldCandidateTaxonId',
    'names',
  ])
    if (Object.hasOwn(content, obsoleteField))
      fail(`${content.contentId} retains obsolete field ${obsoleteField}`);
  const scienceSubject = scienceSubjects.get(content.scienceSubjectId);
  if (!scienceSubject)
    fail(`${content.contentId} references missing science subject ${content.scienceSubjectId}`);
  if (content.entityKind === 'species') {
    if (
      scienceSubject.scienceGate.gateStatus !== 'APPROVED' ||
      scienceSubject.scienceGate.playerVisibility !== 'PUBLIC_SPECIES'
    )
      fail(`${content.contentId} is not backed by APPROVED + PUBLIC_SPECIES science`);
    if (content.proxyUsage) fail(`${content.contentId} species cannot define proxyUsage`);
  } else if (content.entityKind === 'functional_group') {
    if (
      scienceSubject.scienceGate.gateStatus !== 'HOLD' ||
      scienceSubject.scienceGate.playerVisibility !== 'PUBLIC_FUNCTIONAL_GROUP'
    )
      fail(`${content.contentId} proxy is not backed by HOLD + PUBLIC_FUNCTIONAL_GROUP science`);
    if (JSON.stringify(content.proxyUsage?.allowedStudyIds) !== JSON.stringify([manifest.studyId]))
      fail(`${content.contentId} must be allowlisted only for Study 01`);
  } else fail(`${content.contentId} has invalid entityKind`);
  requireRefs(content.science.claimIds, claims, `${content.contentId} science claims`);
  for (const fact of content.science.playerFacts) {
    requireRefs(fact.claimIds, claims, `player fact in ${content.contentId}`);
    for (const claimId of fact.claimIds) {
      const claim = claims.get(claimId);
      const claimGate = scienceSubjects.get(claim.subjectId).scienceGate;
      if (
        !claim.playerFactEligible ||
        claim.confidence === 'LOW' ||
        claim.evidenceLevel !== 'SCIENTIFIC_FACT'
      )
        fail(`player fact in ${content.contentId} exposes unsafe claim ${claimId}`);
      if (!claimGate.approvedClaimIds.includes(claimId))
        fail(`player fact in ${content.contentId} exposes unapproved claim ${claimId}`);
    }
    if (fact.text.includes(heldCandidate.acceptedScientificName))
      fail(`player fact in ${content.contentId} leaks held candidate name`);
  }
  for (const [name, parameter] of Object.entries(content.gameplay.parameters))
    if (parameter.classification !== 'GAMEPLAY_ONLY')
      fail(`game parameter ${content.contentId}.${name} is not GAMEPLAY_ONLY`);
}
if (entityIds.size !== expectedRoster.size) fail('Study 01 roster is incomplete');

for (const path of manifest.evidenceMappingFiles) {
  const evidence = readJson(`packages/game-content/src/${path}`);
  if (evidence.schemaVersion !== 1) fail(`${path} schemaVersion must be 1`);
  assertCanonicalId(evidence.id, 'evidence mapping collection id');
  if (evidence.studyId !== manifest.studyId) fail(`${path} does not reference canonical Study 01`);
  const expectedMappingIds = new Set([
    'abstraction.study01.rice-leafhopper',
    'abstraction.study01.spider-leafhopper',
    'abstraction.study01.water-chironomid-spider',
    'abstraction.study01.water-vegetation-frog',
  ]);
  const mappingIds = new Set();
  for (const mapping of evidence.mappings) {
    assertCanonicalId(mapping.id, 'evidence mapping id');
    if (mappingIds.has(mapping.id)) fail(`duplicate evidence mapping id: ${mapping.id}`);
    mappingIds.add(mapping.id);
    requireRefs(mapping.evidenceClaimIds, claims, `${mapping.id} evidence claims`);
    if (mapping.parameterClass !== 'GAMEPLAY_ONLY')
      fail(`${mapping.id} does not label gameplay parameters`);
    if (
      !mapping.evidence ||
      !mapping.model ||
      !mapping.abstraction ||
      !['HIGH', 'MEDIUM'].includes(mapping.confidence)
    )
      fail(`${mapping.id} lacks a player-safe Evidence/Model/Abstraction/Confidence mapping`);
  }
  if (
    mappingIds.size !== expectedMappingIds.size ||
    [...expectedMappingIds].some((id) => !mappingIds.has(id))
  )
    fail(`${path} must contain exactly the four canonical Study 01 mappings`);
  for (const exclusion of evidence.excludedAssertions)
    requireRefs(exclusion.claimIds, claims, `excluded assertion ${exclusion.assertion}`);
}

const contractFiles = [
  ...walkFiles('docs/product'),
  ...walkFiles('docs/design'),
  ...walkFiles('docs/science'),
  ...walkFiles('docs/architecture'),
  ...walkFiles('packages/science-data'),
  ...walkFiles('packages/game-content'),
].filter(
  (path) =>
    ['.md', '.json', '.ts', '.mjs'].includes(extname(path)) &&
    !path.endsWith('validate.mjs') &&
    !path.endsWith('.test.ts'),
);
const legacyPatterns = [
  [/proxy\.jp_paddy_chironomid/g, 'legacy chironomid proxy ID'],
  [/(?<![a-z0-9.-])paddy-chironomid-guild(?![a-z0-9.-])/g, 'legacy chironomid guild ID'],
  [
    /species\.(?:oryza_sativa|nephotettix_cincticeps|pardosa_pseudoannulata|dryophytes_leopardus)/g,
    'legacy gameplay species ID',
  ],
  [/study-01-a-living-paddy/g, 'legacy Study 01 ID'],
  [/study\.a_living_paddy\.vs/g, 'legacy Study 01 ID'],
  [/SCIENCE_GATE_PASS|FUNCTIONAL_PROXY_FOR_HELD_TAXON/g, 'legacy content status'],
  [
    /heldCandidateTaxonId|scientificName[^\n]{0,40}(?:must be|必须为)\s*(?:`)?null/g,
    'obsolete proxy candidate/null contract',
  ],
  [/functional_group_only/g, 'legacy player visibility'],
  [/gateStatus\s*[:=]\s*(?:`|"|')?(?:PASS|EXCLUDED)/g, 'legacy Science Gate status'],
  [/\bPASS\b|\bEXCLUDED\b/g, 'legacy Science Gate enum'],
  [/"SPECIES"\s*\|\s*"FUNCTIONAL_GROUP"/g, 'duplicate wire entity-kind enum'],
  [
    /[`"](?:contradicted|weakly_supported|supported|strongly_supported|insufficient)[`"]+/g,
    'legacy Evidence status enum',
  ],
  [/packages\/game-content\/src\/species/g, 'obsolete game-content path'],
  [/90 秒重连|重连 90 秒|reconnect 90s/g, 'stale reconnect grace'],
  [/允许.*修改选择|可以更换角色|Ready 前可以换角色/g, 'role rebinding after selection'],
  [
    /\/api\/v1\/resumes|experiment\.checkpoint\.request|ExperimentCheckpointV1|SAVE_INCOMPATIBLE/g,
    'deferred durable-resume protocol',
  ],
];
for (const path of contractFiles) {
  const text = readText(path);
  if (
    path.startsWith('packages/game-content/') &&
    text.includes(heldCandidate.acceptedScientificName)
  )
    fail(`${path} leaks held candidate scientific name into game-content`);
  for (const [pattern, label] of legacyPatterns) {
    pattern.lastIndex = 0;
    if (pattern.test(text)) fail(`${path} contains ${label}`);
  }
}

const requiredDocumentContracts = new Map([
  [
    'docs/product/PRODUCT.md',
    [
      'study.jp-paddy.living-paddy',
      '四个观察日',
      '三次 Advance Day',
      '每天 2 点 Intervention Capacity',
      '120 秒',
      'HOLD + PUBLIC_FUNCTIONAL_GROUP',
    ],
  ],
  [
    'docs/product/GAME_DESIGN.md',
    [
      'study.jp-paddy.living-paddy',
      'Day 1–4，三次 Resolve',
      '每位玩家每个 Day 获得 2 点',
      '120 秒宽限期',
      '角色绑定后直到 Room 销毁都不能切换',
    ],
  ],
  [
    'docs/product/MVP_PLAN.md',
    ['四个观察日', '三次同步 Advance Day', '120 秒重连', 'HOLD + PUBLIC_FUNCTIONAL_GROUP'],
  ],
  [
    'docs/design/UX_SPEC.md',
    ['120 秒宽限期', '绑定后直到 Room 销毁都不能切换', 'organism.jp-paddy.chironomid-proxy'],
  ],
  [
    'docs/architecture/CONTENT_SCHEMA.md',
    [
      'study.jp-paddy.living-paddy',
      'interventionCapacityPerRolePerDay: 2',
      'reconnectGraceSeconds: 120',
      'HOLD + PUBLIC_FUNCTIONAL_GROUP',
    ],
  ],
  [
    'docs/architecture/PROTOCOL.md',
    [
      'study.jp-paddy.living-paddy',
      'capacityRemaining: number',
      'allowReconnection(client, 120)',
      '每个 seat 只能成功选择一次角色',
    ],
  ],
]);
for (const [path, fragments] of requiredDocumentContracts) {
  const document = readText(path);
  for (const fragment of fragments)
    if (!document.includes(fragment))
      fail(`${path} is missing canonical contract fragment: ${fragment}`);
}

for (const path of walkFiles('docs/product').filter((candidate) => candidate.endsWith('.md'))) {
  const markdown = readText(path);
  for (const match of markdown.matchAll(/\]\((\.\.\/science\/[^)#?]+)(?:#[^)]*)?\)/g)) {
    const target = resolve(repoRoot, dirname(path), decodeURIComponent(match[1]));
    if (!existsSync(target)) fail(`${path} has broken docs/science link: ${match[1]}`);
  }
}

console.log(
  `Validated ${sources.size} sources, ${claims.size} claims, ${taxa.size} candidate taxa, ` +
    `${functionalGroups.size} functional group, ${interactionIds.size} interactions, ` +
    `${entityIds.size} Study 01 roster slots, canonical contracts and product science links.`,
);
