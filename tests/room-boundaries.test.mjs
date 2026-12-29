import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { evaluate } from '../src/room.mjs';
import { parseJSON } from '../src/json.mjs';

const model = { project: 'ANNEX', revision: '03', axes: 'RH_Z_UP', bounds_mm: [8000, 5000, 4000] };
const note = { id: '0004', revision: '03', pin: [2, 2, 1], eye: [8, 2, 1], unit: 'm',
  direction: [-1, 0, 0], up: [0, -1, 0], text: '  Clear the north opening? ↗\n' };
const packet = notes => ({ project: model.project, axes: model.axes, notes });
const run = (...notes) => evaluate(model, packet(notes));

test('a rolled view from the wall preserves the exact note in metres, cm and mm', () => {
  const expected = { id: '0004', revision: '03', pin_mm: [2000,2000,1000],
    eye_mm: [8000,2000,1000], direction: [-1,0,0], up: [0,-1,0], text: note.text };
  for (const [unit, pin, eye] of [['m', [2,2,1], [8,2,1]], ['cm',[200,200,100],[800,200,100]], ['mm',[2000,2000,1000],[8000,2000,1000]]]) {
    assert.deepEqual(run({ ...note, unit, pin, eye }).current, [expected]);
  }
  assert.deepEqual(run({ ...note, unit:'mm', eye:[8001,2000,1000] }).quarantined,
    [{ id:'0004', code:'out_of_bounds' }]);
});

test('revision precedes unit, then camera, then bounds, with text ordering', () => {
  const bad = { ...note, eye:[-2,0,0], up:[1,0,0] };
  const rows = [{ ...bad, id:'2' }, { ...bad, unit:'yard', id:'10' },
    { ...bad, revision:'3', unit:'yard', id:'01' }];
  assert.deepEqual(run(...rows).quarantined, [
    {id:'01',code:'revision_mismatch'}, {id:'10',code:'unknown_unit'}, {id:'2',code:'invalid_camera'}]);
  assert.deepEqual(run(...rows), run(...rows.reverse()));
  assert.deepEqual(run(note, { ...note, revision:'01' }), {status:'invalid', code:'duplicate_note', id:'0004'});
  assert.deepEqual(evaluate(model, {project:'OTHER', notes:[null,null]}), {status:'invalid',code:'project_mismatch'});
});

test('bounds are closed on all six faces for the eye and the pin', () => {
  for (const field of ['pin','eye']) for (const i of [0,1,2]) {
    const max = model.bounds_mm[i];
    for (const [v, pass] of [[0,true],[max,true],[-1,false],[max+1,false]]) {
      const xyz = [50,60,70]; xyz[i] = v;
      assert.equal(run({ ...note, unit:'mm',[field]:xyz }).status, pass ? 'ok':'review');
    }
  }
});

test('all signed principal-axis pairs obey orthogonality, including vertical views', () => {
  const vs = [[1,0,0],[0,1,0],[0,0,1],[-1,0,0],[0,-1,0],[0,0,-1]];
  for (const direction of vs) for (const up of vs) {
    const possible = direction.findIndex(Boolean) !== up.findIndex(Boolean);
    assert.equal(run({ ...note,direction,up }).status,possible ? 'ok' : 'review');
  }
  for (const direction of [[0,0,0],[1,1,0],[2,0,0]]) {
    assert.equal(run({ ...note,direction }).quarantined[0].code,'invalid_camera');
  }
});

test('reject malformed input, preserve identity and return empty sets when appropriate', () => {
  assert.throws(() => evaluate(model,{...packet([note]), axes:'RH_Y_UP'}),/frame/);
  for (const pin of [[1,1], ['1',2,3], [true,2,3], [1.5,1,1], [2**53,1,1]]) {
    assert.throws(() => run({ ...note,pin }), /integers/);
  }
  assert.deepEqual(run(), {status:'ok',project:'ANNEX',revision:'03',current:[],quarantined:[]});
  assert.throws(() => parseJSON('{"a":1,"\\u0061":2}'),/Duplicate/);
  assert.deepEqual(parseJSON('{"a":"{\\\"x\\\":0}", "b":[{"a":2}]}'),{a:'{"x":0}',b:[{a:2}]});
});

test('CLI accepts spaces, UTF-8 BOM and failure diagnostics without business output', t => {
  const dir = mkdtempSync(join(tmpdir(), 'room check '));
  t.after(() => rmSync(dir,{recursive:true,force:true}));
  const cli = fileURLToPath(new URL('../cli.mjs',import.meta.url));
  const call = (...args) => spawnSync(process.execPath,[cli,...args],{encoding:'utf8'});
  writeFileSync(join(dir,'model.json'), '\uFEFF'+JSON.stringify(model));
  writeFileSync(join(dir,'notes.json'),JSON.stringify(packet([note])));
  const ok=call(dir);
  assert.equal(ok.status,0); assert.equal(ok.stderr,'');
  assert.deepEqual(JSON.parse(ok.stdout),run(note));
  writeFileSync(join(dir,'notes.json'),'{"project":"ANNEX","project":"ANNEX"}');
  for (const args of [[dir],[],[dir,dir],[join(dir,'missing')]]) {
    const fail=call(...args);
    assert.notEqual(fail.status,0); assert.equal(fail.stdout,''); assert.ok(fail.stderr.length);
  }
});
