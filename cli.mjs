#!/usr/bin/env node
import { lstatSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseJSON } from './src/json.mjs';
import { evaluate } from './src/room.mjs';

function load(directory, name) {
  const path = join(directory, name);
  if (!lstatSync(path).isFile()) throw new Error(name + ' must be a regular file');
  const raw = new TextDecoder('utf-8', { fatal: true }).decode(readFileSync(path));
  return parseJSON(raw);
}

try {
  const [directory, ...extra] = process.argv.slice(2);
  if (!directory || extra.length) throw new Error('Usage: node cli.mjs DIRECTORY');
  const report = evaluate(load(directory, 'model.json'), load(directory, 'notes.json'));
  process.stdout.write(JSON.stringify(report) + '\n');
} catch (error) {
  process.stderr.write('Cannot evaluate room: ' + error.message + '\n');
  process.exitCode = 1;
}
