export const STUDY_01_ID = 'study.jp-paddy.living-paddy' as const;

export const STUDY_01_INTERVENTION_TYPE_IDS = [
  'intervention.environment.irrigate-patch',
  'intervention.environment.drain-patch',
  'intervention.environment.shade-patch',
  'intervention.environment.no-intervention',
  'intervention.biological.relocate-cluster',
  'intervention.biological.place-refuge',
  'intervention.biological.temporary-exclosure',
  'intervention.biological.no-intervention',
] as const;

export type Study01InterventionTypeId = (typeof STUDY_01_INTERVENTION_TYPE_IDS)[number];
