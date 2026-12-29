// JSON.parse may round a fractional input to a whole number, including zero.
// A rounded fraction must never pass a whole-coordinate check.
function checkNumber(token) {
  const number=Number(token);
  if (!Number.isFinite(number)) throw new TypeError('Unrepresentable JSON number');
  if (!Number.isInteger(number) || !/[.eE]/.test(token)) return;
  const [base,power='0']=token.split(/[eE]/);
  const dot=base.indexOf('.');
  const fraction=(dot<0?0:base.length-dot-1)-Number(power);
  if (fraction>0 && /[1-9]/.test(base.replace('.','').slice(-fraction))) {
    throw new TypeError('Fractional JSON number would round to an integer');
  }
}

/** Reject duplicate object members before relying on a parsed identity. */
export function parseJSON(source) {
  if (typeof source !== 'string') throw new TypeError('Expected JSON text');
  const text = source.replace(/^\uFEFF/, '');
  const data = JSON.parse(text);
  // Syntax is known valid. Strings are single tokens, including escaped quotes.
  const stack = [];
  const tokens = /"[^"\\]*(?:\\.[^"\\]*)*"|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?|[{}[\]]/g;
  const colon = /\s*:/y;
  for (const token of text.matchAll(tokens)) {
    const value = token[0];
    if (value === '{' || value === '[') {
      if (stack.length >= 64) throw new RangeError('JSON nesting exceeds 64 levels');
      stack.push(value === '{' ? new Set() : null);
    } else if (value === '}' || value === ']') {
      stack.pop();
    } else if (value[0]!=='"') {
      checkNumber(value);
    } else {
      const keys = stack.at(-1);
      colon.lastIndex = token.index + value.length;
      if (!keys || !colon.test(text)) continue;
      const key = JSON.parse(value);
      if (keys.has(key)) throw new TypeError('Duplicate JSON key ' + key);
      keys.add(key);
    }
  }
  return data;
}
