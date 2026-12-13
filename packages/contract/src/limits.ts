/** The limits the contract itself enforces (data-model.md, "Limits"). Platform limits are not here. */
export const LIMITS = {
  segmentBytes: 200,
  pathBytes: 1000,
  pathSegments: 16,
  documentBytes: 256 * 1024,
  documentDepth: 32,
  opsPerWrite: 50,
  rules: 64,
  where: 10,
  inValues: 30,
  queryLimitMax: 1000,
  subscriptionsPerPage: 64,
  idempotencyKeyMin: 16,
  idempotencyKeyMax: 128,
  filesPerArtefact: 200,
  fileBytes: 10 * 1024 * 1024,
  artefactBytes: 50 * 1024 * 1024,
} as const;
