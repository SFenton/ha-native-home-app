/** The room and custom-light state-word corpus was retired with its primitives. */
import { readdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
const root = path.resolve(import.meta.dirname, '../contract/corpus');
for (const folder of ['accept', 'reject']) for (const name of readdirSync(path.join(root, folder))) if (name.startsWith('state-words-')) unlinkSync(path.join(root, folder, name));
const indexPath = path.join(root, 'index.json');
const index = JSON.parse(readFileSync(indexPath, 'utf8'));
index.cases = index.cases.filter((entry: { file: string }) => !entry.file.includes('/state-words-'));
writeFileSync(indexPath, `${JSON.stringify(index, null, 2)}\n`);
