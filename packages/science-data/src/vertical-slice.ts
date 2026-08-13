import claims from '../evidence/claims.json';
import sources from '../evidence/sources.json';
import geography from '../geography/geography.json';
import habitat from '../habitat/habitats.json';
import diet from '../diet/diet.json';
import interactions from '../interactions/interactions.json';
import taxonomy from '../taxonomy/taxa.json';

import { scienceDataDocumentsSchema, type ScienceDataDocuments } from './schemas/index.js';

function deepFreeze<T>(value: T): Readonly<T> {
  if (value !== null && typeof value === 'object' && !Object.isFrozen(value)) {
    for (const nested of Object.values(value)) deepFreeze(nested);
    Object.freeze(value);
  }
  return value;
}

/** Parsed Study 01 science records. Machine validation does not replace human Science Gate review. */
export const study01ScienceData: ScienceDataDocuments = deepFreeze(
  scienceDataDocumentsSchema.parse({
    sources,
    claims,
    taxonomy,
    geography,
    habitat,
    diet,
    interactions,
  }),
) as ScienceDataDocuments;
