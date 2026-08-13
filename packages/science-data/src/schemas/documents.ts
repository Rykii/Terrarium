import { z } from 'zod';

import { claimsDocumentSchema } from './claim.js';
import { dietDocumentSchema } from './diet.js';
import { geographyDocumentSchema } from './geography.js';
import { habitatDocumentSchema } from './habitat.js';
import { interactionsDocumentSchema } from './interaction.js';
import { sourcesDocumentSchema } from './source.js';
import { taxonomyDocumentSchema } from './taxonomy.js';

export const scienceDataDocumentsSchema = z.strictObject({
  sources: sourcesDocumentSchema,
  claims: claimsDocumentSchema,
  taxonomy: taxonomyDocumentSchema,
  geography: geographyDocumentSchema,
  habitat: habitatDocumentSchema,
  diet: dietDocumentSchema,
  interactions: interactionsDocumentSchema,
});

export type ScienceDataDocuments = z.infer<typeof scienceDataDocumentsSchema>;
