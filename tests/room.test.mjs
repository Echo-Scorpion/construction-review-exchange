import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { evaluate } from '../src/room.mjs';

const read = path => JSON.parse(readFileSync(new URL('../' + path, import.meta.url)));
const model = read('examples/01-mixed-revisions/model.json');
const incoming = read('examples/01-mixed-revisions/notes.json');

test('mixed revisions match the independent answer without editing the packet', () => {
  const before = structuredClone([model, incoming]);
  const result = evaluate(model, incoming);
  assert.deepStrictEqual(result, read('expected/01-mixed-revisions.json'));
  assert.deepStrictEqual([model, incoming], before);
  result.current[0].up[0] = 77;
  assert.deepStrictEqual([model, incoming], before);
});
