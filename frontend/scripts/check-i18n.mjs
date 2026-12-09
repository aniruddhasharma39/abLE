import fs from 'node:fs';
import path from 'node:path';

const SRC_DIR = path.resolve(import.meta.dirname, '../src');
const TARGETS = [path.join(SRC_DIR, 'App.tsx'), path.join(SRC_DIR, 'components')];

function walk(dirOrFile) {
  if (!fs.existsSync(dirOrFile)) return [];
  const stat = fs.statSync(dirOrFile);
  if (stat.isFile()) return dirOrFile.endsWith('.tsx') ? [dirOrFile] : [];
  return fs.readdirSync(dirOrFile).flatMap((entry) => walk(path.join(dirOrFile, entry)));
}

const files = TARGETS.flatMap(walk);
const violations = [];

for (const file of files) {
  const content = fs.readFileSync(file, 'utf8');
  const matches = content.matchAll(/>([^<{}\n]+)</g);
  for (const match of matches) {
    const text = match[1]?.trim();
    if (text && /[A-Za-z\u0900-\u097F]/.test(text)) {
      violations.push(`${path.relative(SRC_DIR, file)}: "${text}"`);
    }
  }
}

if (violations.length > 0) {
  console.error('Hard-coded UI strings found:\n' + violations.join('\n'));
  process.exit(1);
}

console.log('i18n check passed: zero hard-coded UI strings.');
