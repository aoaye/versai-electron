/**
 * Nest CLI re-exports the production Transformers.js engine (VRS-127).
 * Prefixes and MRL truncation are applied by ModelManager wrappers, not here.
 */
export { createTransformersEmbeddingEngine as createTransformersEngine } from '../../../src/main/retrieval/transformersEmbeddingEngine'
