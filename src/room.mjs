const scale = new Map([['mm', 1], ['cm', 10], ['m', 1000]]);

function requireInput(condition, message) {
  if (!condition) throw new TypeError(message);
}

function label(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

function vector(v) {
  return Array.isArray(v) && v.length === 3 && [0, 1, 2].every(i => Number.isSafeInteger(v[i]));
}

const dot = (a, b) => a[0]*b[0] + a[1]*b[1] + a[2]*b[2];
const inside = (p, bounds) => p.every((n, i) => n >= 0 && n <= bounds[i]);

function assess(note, model) {
  const { id, revision, unit, pin, eye, direction, up, text } = note;
  const withhold = code => ({ id, code });
  requireInput(label(revision), id + ' needs a text revision');
  if (revision !== model.revision) return withhold('revision_mismatch');
  requireInput(label(unit), id + ' needs a unit');
  if (!scale.has(unit)) return withhold('unknown_unit');
  requireInput(vector(pin) && vector(eye) && vector(direction) && vector(up),
    id + ' requires three safe integers per vector');
  requireInput(typeof text === 'string', id + ' requires comment text');
  if (dot(direction, direction) !== 1 || dot(up, up) !== 1 || dot(direction, up) !== 0) {
    return withhold('invalid_camera');
  }
  const convert = v => v.map(n => n * scale.get(unit));
  const pin_mm = convert(pin);
  const eye_mm = convert(eye);
  if (!inside(pin_mm, model.bounds_mm) || !inside(eye_mm, model.bounds_mm)) {
    return withhold('out_of_bounds');
  }
  return { id, revision, pin_mm, eye_mm, direction: [...direction], up: [...up], text };
}

/** A compact decision report. Keep the original packet for review and return. */
export function evaluate(model, packet) {
  requireInput(label(model?.project) && label(packet?.project), 'Missing project identifier');
  if (model.project !== packet.project) return { status: 'invalid', code: 'project_mismatch' };
  requireInput(Array.isArray(packet.notes), 'Expected an array of notes');
  const notes = new Map();
  for (const note of packet.notes) {
    requireInput(label(note?.id), 'Missing note identifier');
    if (notes.has(note.id)) return { status: 'invalid', code: 'duplicate_note', id: note.id };
    notes.set(note.id, note);
  }
  requireInput(model.axes === 'RH_Z_UP' && packet.axes === model.axes,
    'Unsupported coordinate frame. Both axes must be RH_Z_UP');
  requireInput(label(model.revision) && vector(model.bounds_mm) && model.bounds_mm.every(n => n >= 0),
    'Expected a text model revision and three nonnegative integer bounds_mm');
  const current = [], quarantined = [];
  for (const id of [...notes.keys()].sort()) {
    const row = assess(notes.get(id), model);
    (row.code ? quarantined : current).push(row);
  }
  return { status: quarantined.length ? 'review' : 'ok', project: model.project,
    revision: model.revision, current, quarantined };
}
