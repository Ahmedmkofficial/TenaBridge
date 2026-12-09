import { readFile } from 'node:fs/promises';
import { URL } from 'node:url';
import process from 'node:process';

const flatten = (value, prefix = '') =>
  Object.entries(value).flatMap(([key, child]) => {
    const path = prefix ? `${prefix}.${key}` : key;
    return typeof child === 'object' && child !== null
      ? flatten(child, path)
      : [path];
  });

const [am, en] = await Promise.all([
  readFile(new URL('../messages/am.json', import.meta.url), 'utf8').then(JSON.parse),
  readFile(new URL('../messages/en.json', import.meta.url), 'utf8').then(JSON.parse),
]);

const amKeys = new Set(flatten(am));
const enKeys = new Set(flatten(en));
const missingAm = [...enKeys].filter((key) => !amKeys.has(key));
const missingEn = [...amKeys].filter((key) => !enKeys.has(key));

if (missingAm.length || missingEn.length) {
  process.stderr.write('Locale key mismatch\n');
  if (missingAm.length) process.stderr.write(`Missing in am: ${missingAm.join(', ')}\n`);
  if (missingEn.length) process.stderr.write(`Missing in en: ${missingEn.join(', ')}\n`);
  process.exit(1);
}

process.stdout.write(`i18n parity passed (${amKeys.size} keys)\n`);
