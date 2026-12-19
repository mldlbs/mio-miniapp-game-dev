#!/usr/bin/env node
// B02 hidden-manifest contract regression: missing required case categories must never pass.
import assert from 'node:assert/strict';
import { missingRequiredHiddenKinds } from './bench-judge-b02.mjs';

const required = ['defect-trigger', 'illegal-state', 'save-roundtrip', 'regression'];
assert.deepEqual(missingRequiredHiddenKinds({ cases: required.map((kind, i) => ({ id: String(i), kind })) }), []);
assert.deepEqual(missingRequiredHiddenKinds({ cases: [{ id: 'x', kind: 'defect-trigger' }] }),
  ['illegal-state', 'save-roundtrip', 'regression']);
assert.deepEqual(missingRequiredHiddenKinds({ cases: [] }), required);
assert.deepEqual(missingRequiredHiddenKinds({}), required);
console.log('B02 judge contract: 4/4 passed');
