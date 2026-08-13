import { study01ScienceData } from '@terrarium/science-data';

import { compileGameContent } from './compiler/index.js';
import type { GameContentCompilerInput } from './compiler/types.js';
import manifest from './manifest.json';
import chironomidProxy from './organisms/chironomid-proxy.json';
import frog from './organisms/frog.json';
import leafhopper from './organisms/leafhopper.json';
import rice from './organisms/rice.json';
import spider from './organisms/spider.json';
import frogWaterAbstraction from './vertical-slice/abstractions/frog-water.json';
import guildWaterSubsidyAbstraction from './vertical-slice/abstractions/guild-water-subsidy.json';
import riceLeafhopperAbstraction from './vertical-slice/abstractions/rice-leafhopper.json';
import riceWaterAbstraction from './vertical-slice/abstractions/rice-water.json';
import spiderPreyAbstraction from './vertical-slice/abstractions/spider-prey.json';
import frogWaterEvidence from './vertical-slice/evidence-rules/frog-water.json';
import ricePressureEvidence from './vertical-slice/evidence-rules/rice-pressure.json';
import spiderPreyContextEvidence from './vertical-slice/evidence-rules/spider-prey-context.json';
import waterGuildEvidence from './vertical-slice/evidence-rules/water-guild.json';
import guildSpiderInteraction from './vertical-slice/interactions/chironomid-guild-spider.json';
import leafhopperRiceInteraction from './vertical-slice/interactions/leafhopper-rice.json';
import spiderGuildInteraction from './vertical-slice/interactions/spider-chironomid-guild.json';
import spiderLeafhopperInteraction from './vertical-slice/interactions/spider-leafhopper.json';
import waterGuildInteraction from './vertical-slice/interactions/water-chironomid-guild.json';
import waterFrogInteraction from './vertical-slice/interactions/water-frog.json';
import waterRiceInteraction from './vertical-slice/interactions/water-rice.json';
import biologicalFrogStress from './vertical-slice/observations/biological-frog-stress.json';
import biologicalGuildDecline from './vertical-slice/observations/biological-guild-decline.json';
import biologicalLeafhopperFeeding from './vertical-slice/observations/biological-leafhopper-feeding.json';
import biologicalSpiderTraces from './vertical-slice/observations/biological-spider-traces.json';
import environmentalRiceWater from './vertical-slice/observations/environment-rice-water.json';
import environmentalSoilBuffer from './vertical-slice/observations/environment-soil-buffer.json';
import environmentalWarmingLight from './vertical-slice/observations/environment-warming-light.json';
import environmentalWaterRetention from './vertical-slice/observations/environment-water-retention.json';
import study01 from './vertical-slice/study-01.json';

const GENERATED_AT = '2026-08-13T00:00:00.000Z';

const compilerManifest = {
  schemaVersion: manifest.schemaVersion,
  contentVersion: manifest.contentVersion,
  engineContractVersion: manifest.engineContractVersion,
  studyId: manifest.studyId,
  observationDays: manifest.observationDays,
  advanceCount: manifest.advanceCount,
  interventionCapacityPerRolePerDay: manifest.interventionCapacityPerRolePerDay,
  reconnectGraceSeconds: manifest.reconnectGraceSeconds,
  roleBinding: manifest.roleBinding,
  durableSaveResume: manifest.durableSaveResume,
};

function source(file: string, value: unknown) {
  return { file, value } as const;
}

function createStudy01CompilerInput(generatedAt: string): GameContentCompilerInput {
  return {
    generatedAt,
    scienceData: study01ScienceData,
    sources: {
      manifest: source('packages/game-content/src/manifest.json', compilerManifest),
      entities: [
        source('packages/game-content/src/organisms/chironomid-proxy.json', chironomidProxy),
        source('packages/game-content/src/organisms/frog.json', frog),
        source('packages/game-content/src/organisms/leafhopper.json', leafhopper),
        source('packages/game-content/src/organisms/rice.json', rice),
        source('packages/game-content/src/organisms/spider.json', spider),
      ],
      interactions: [
        source(
          'packages/game-content/src/vertical-slice/interactions/chironomid-guild-spider.json',
          guildSpiderInteraction,
        ),
        source(
          'packages/game-content/src/vertical-slice/interactions/leafhopper-rice.json',
          leafhopperRiceInteraction,
        ),
        source(
          'packages/game-content/src/vertical-slice/interactions/spider-chironomid-guild.json',
          spiderGuildInteraction,
        ),
        source(
          'packages/game-content/src/vertical-slice/interactions/spider-leafhopper.json',
          spiderLeafhopperInteraction,
        ),
        source(
          'packages/game-content/src/vertical-slice/interactions/water-chironomid-guild.json',
          waterGuildInteraction,
        ),
        source(
          'packages/game-content/src/vertical-slice/interactions/water-frog.json',
          waterFrogInteraction,
        ),
        source(
          'packages/game-content/src/vertical-slice/interactions/water-rice.json',
          waterRiceInteraction,
        ),
      ],
      studies: [source('packages/game-content/src/vertical-slice/study-01.json', study01)],
      observations: [
        source(
          'packages/game-content/src/vertical-slice/observations/biological-frog-stress.json',
          biologicalFrogStress,
        ),
        source(
          'packages/game-content/src/vertical-slice/observations/biological-guild-decline.json',
          biologicalGuildDecline,
        ),
        source(
          'packages/game-content/src/vertical-slice/observations/biological-leafhopper-feeding.json',
          biologicalLeafhopperFeeding,
        ),
        source(
          'packages/game-content/src/vertical-slice/observations/biological-spider-traces.json',
          biologicalSpiderTraces,
        ),
        source(
          'packages/game-content/src/vertical-slice/observations/environment-rice-water.json',
          environmentalRiceWater,
        ),
        source(
          'packages/game-content/src/vertical-slice/observations/environment-soil-buffer.json',
          environmentalSoilBuffer,
        ),
        source(
          'packages/game-content/src/vertical-slice/observations/environment-warming-light.json',
          environmentalWarmingLight,
        ),
        source(
          'packages/game-content/src/vertical-slice/observations/environment-water-retention.json',
          environmentalWaterRetention,
        ),
      ],
      evidenceRules: [
        source(
          'packages/game-content/src/vertical-slice/evidence-rules/frog-water.json',
          frogWaterEvidence,
        ),
        source(
          'packages/game-content/src/vertical-slice/evidence-rules/rice-pressure.json',
          ricePressureEvidence,
        ),
        source(
          'packages/game-content/src/vertical-slice/evidence-rules/spider-prey-context.json',
          spiderPreyContextEvidence,
        ),
        source(
          'packages/game-content/src/vertical-slice/evidence-rules/water-guild.json',
          waterGuildEvidence,
        ),
      ],
      abstractions: [
        source(
          'packages/game-content/src/vertical-slice/abstractions/frog-water.json',
          frogWaterAbstraction,
        ),
        source(
          'packages/game-content/src/vertical-slice/abstractions/guild-water-subsidy.json',
          guildWaterSubsidyAbstraction,
        ),
        source(
          'packages/game-content/src/vertical-slice/abstractions/rice-leafhopper.json',
          riceLeafhopperAbstraction,
        ),
        source(
          'packages/game-content/src/vertical-slice/abstractions/rice-water.json',
          riceWaterAbstraction,
        ),
        source(
          'packages/game-content/src/vertical-slice/abstractions/spider-prey.json',
          spiderPreyAbstraction,
        ),
      ],
    },
  };
}

/** Internal verification hook; the package root exports only the validated immutable result. */
export function compileStudy01ForVerification(generatedAt: string) {
  return compileGameContent(createStudy01CompilerInput(generatedAt));
}

const compilation = compileStudy01ForVerification(GENERATED_AT);
if (!compilation.success) {
  const diagnostics = compilation.diagnostics
    .map(
      ({ code, file, jsonPath, referencedId, message }) =>
        `${code} ${file}${jsonPath}${referencedId === undefined ? '' : ` [${referencedId}]`}: ${message}`,
    )
    .join('\n');
  throw new Error(`Study 01 content compilation failed:\n${diagnostics}`);
}

const runtimeStudy = compilation.bundle.runtime.studies['study.jp-paddy.living-paddy'];
if (runtimeStudy === undefined) {
  throw new Error('Study 01 content compilation succeeded without the required runtime Study.');
}

export const study01ContentBundle = compilation.bundle;
export const study01ContentHash = compilation.contentHash;
export const study01RuntimeStudy = runtimeStudy;
export const study01InitialWorld = runtimeStudy.initialWorld;
export const study01Compilation = Object.freeze({
  success: true as const,
  bundle: study01ContentBundle,
  contentHash: study01ContentHash,
});
