import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const packageRoot = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(packageRoot, "../..");

const readJson = (path) => JSON.parse(readFileSync(resolve(repoRoot, path), "utf8"));
const fail = (message) => {
  throw new Error(message);
};
const uniqueMap = (records, label) => {
  const map = new Map();
  for (const record of records) {
    if (!record.id) fail(`${label} record is missing id`);
    if (map.has(record.id)) fail(`duplicate ${label} id: ${record.id}`);
    map.set(record.id, record);
  }
  return map;
};
const requireRefs = (ids, map, context) => {
  if (!Array.isArray(ids) || ids.length === 0) fail(`${context} has no references`);
  for (const id of ids) if (!map.has(id)) fail(`${context} references missing id: ${id}`);
};

const sourcesData = readJson("packages/science-data/evidence/sources.json");
const claimsData = readJson("packages/science-data/evidence/claims.json");
const taxonomyData = readJson("packages/science-data/taxonomy/taxa.json");
const geographyData = readJson("packages/science-data/geography/geography.json");
const habitatData = readJson("packages/science-data/habitat/habitats.json");
const dietData = readJson("packages/science-data/diet/diet.json");
const interactionsData = readJson("packages/science-data/interactions/interactions.json");
const scienceIndex = readJson("packages/science-data/index.json");
for (const path of Object.values(scienceIndex.files))
  readJson(`packages/science-data/${path}`);

const sources = uniqueMap(sourcesData.sources, "source");
const claims = uniqueMap(claimsData.claims, "claim");
const taxa = uniqueMap(taxonomyData.taxa, "taxon");

for (const source of sources.values()) {
  for (const field of ["citation", "url", "accessedAt", "reviewedAt", "notes"])
    if (!source[field]) fail(`source ${source.id} is missing ${field}`);
  if (!source.url.startsWith("https://")) fail(`source ${source.id} URL must use HTTPS`);
}

for (const claim of claims.values()) {
  requireRefs(claim.sourceIds, sources, `claim ${claim.id}`);
  if (!["HIGH", "MEDIUM", "LOW"].includes(claim.confidence))
    fail(`claim ${claim.id} has invalid scientific confidence`);
  if (claim.confidence === "LOW" && claim.playerFactEligible)
    fail(`LOW claim ${claim.id} cannot be player-fact eligible`);
  if (claim.evidenceLevel === "SCIENCE_INFORMED_MODEL" && claim.playerFactEligible)
    fail(`model claim ${claim.id} cannot be player-fact eligible`);
}

const expectedTaxa = new Set([
  "oryza-sativa",
  "nephotettix-cincticeps",
  "chironomus-kiiensis",
  "pardosa-pseudoannulata",
  "dryophytes-leopardus"
]);
if (taxa.size !== expectedTaxa.size || [...expectedTaxa].some((id) => !taxa.has(id)))
  fail("taxonomy must contain exactly the five assigned candidate taxa");

for (const taxon of taxa.values()) {
  requireRefs(taxon.sourceIds, sources, `taxon ${taxon.id}`);
  requireRefs(taxon.claimIds, claims, `taxon ${taxon.id}`);
  for (const field of ["acceptedName", "authority", "acceptedStatus", "nameHistoryScope"])
    if (!taxon[field]) fail(`taxon ${taxon.id} is missing ${field}`);
  for (const gate of ["overall", "taxonomy", "geography", "habitat", "dietInteraction", "gameplayAbstraction"])
    if (!["PASS", "HOLD", "EXCLUDED"].includes(taxon.scienceGate?.[gate]))
      fail(`taxon ${taxon.id} has invalid ${gate} gate`);
  if (!taxon.scienceGate.decision) fail(`taxon ${taxon.id} has no gate decision`);
}

const assertLayerCoverage = (records, key, label) => {
  const ids = new Set(records.map((record) => record[key]).filter(Boolean));
  for (const id of expectedTaxa) if (!ids.has(id)) fail(`${label} is missing ${id}`);
};
assertLayerCoverage(geographyData.records, "taxonId", "geography");
assertLayerCoverage(habitatData.habitats, "taxonId", "habitat");
assertLayerCoverage(dietData.records, "consumerId", "diet");

for (const [label, records] of [
  ["geography", geographyData.records],
  ["habitat", habitatData.habitats],
  ["diet", dietData.records],
  ["interaction", interactionsData.interactions]
]) {
  for (const record of records) requireRefs(record.claimIds, claims, `${label} ${record.id ?? record.taxonId ?? record.consumerId ?? record.functionalGroupId}`);
}

const interactionIds = uniqueMap(interactionsData.interactions, "interaction");
if (interactionIds.size < 4) fail("Study 01 requires a minimal connected interaction set");

const speciesManifest = readJson("packages/game-content/src/species/manifest.json");
const evidenceManifest = readJson("packages/game-content/src/evidence/manifest.json");
for (const file of evidenceManifest.evidenceFiles)
  readJson(`packages/game-content/src/evidence/${file}`);
if (speciesManifest.speciesFiles.length !== 5 || new Set(speciesManifest.speciesFiles).size !== 5)
  fail("game content must contain exactly five unique roster files");

const contentIds = new Set();
for (const file of speciesManifest.speciesFiles) {
  const content = readJson(`packages/game-content/src/species/${file}`);
  if (contentIds.has(content.id)) fail(`duplicate game species id: ${content.id}`);
  contentIds.add(content.id);
  requireRefs(content.science.claimIds, claims, `game species ${content.id}`);

  for (const fact of content.science.playerFacts) {
    requireRefs(fact.claimIds, claims, `player fact in ${content.id}`);
    for (const claimId of fact.claimIds) {
      const claim = claims.get(claimId);
      if (!claim.playerFactEligible || claim.confidence === "LOW" || claim.evidenceLevel !== "SCIENTIFIC_FACT")
        fail(`player fact in ${content.id} exposes ineligible claim ${claimId}`);
    }
  }

  for (const [name, parameter] of Object.entries(content.gameplay.parameters))
    if (parameter.classification !== "GAMEPLAY_ONLY")
      fail(`game parameter ${content.id}.${name} is not GAMEPLAY_ONLY`);

  if (content.contentStatus === "SCIENCE_GATE_PASS") {
    const taxon = taxa.get(content.id);
    if (!taxon || taxon.scienceGate.overall !== "PASS")
      fail(`named game species ${content.id} does not have a passing Science Gate`);
    if (!content.scientificName) fail(`passing species ${content.id} needs a scientific name`);
  } else if (content.contentStatus === "FUNCTIONAL_PROXY_FOR_HELD_TAXON") {
    const candidate = taxa.get(content.heldCandidateTaxonId);
    if (!candidate || candidate.scienceGate.overall !== "HOLD")
      fail(`proxy ${content.id} must point to a held candidate taxon`);
    if (content.scientificName !== null) fail(`proxy ${content.id} must not expose a scientific name`);
  } else {
    fail(`unknown content status for ${content.id}`);
  }
}

const studyEvidence = readJson("packages/game-content/src/evidence/study-01.json");
for (const mapping of studyEvidence.mappings) {
  requireRefs(mapping.evidenceClaimIds, claims, `Study 01 mapping ${mapping.id}`);
  if (mapping.parameterClass !== "GAMEPLAY_ONLY") fail(`Study 01 mapping ${mapping.id} does not label parameters`);
  if (!mapping.model || !mapping.abstraction || !mapping.confidence)
    fail(`Study 01 mapping ${mapping.id} lacks Evidence/Model/Abstraction/Confidence fields`);
}
for (const exclusion of studyEvidence.excludedAssertions)
  requireRefs(exclusion.claimIds, claims, `excluded assertion ${exclusion.assertion}`);

console.log(`Validated ${sources.size} sources, ${claims.size} claims, ${taxa.size} candidate taxa, ${interactionIds.size} interactions and ${contentIds.size} roster slots.`);
