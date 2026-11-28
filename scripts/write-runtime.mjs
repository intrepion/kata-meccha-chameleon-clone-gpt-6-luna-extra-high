import { copyFile, readFile, writeFile } from 'node:fs/promises';

// Keep the Pages entry and original inline-function tests using the same runtime.
const html = new URL('../index.html', import.meta.url);
const original = await readFile(html, 'utf8');
const opening = '  <script>\n';
const closing = '  </script>';
const start = original.indexOf(opening);
const end = original.indexOf(closing, start + opening.length);
if (start === -1 || end === -1 || original.indexOf(opening, start + opening.length) !== -1)
  throw new Error('Expected exactly one inline game script');
const body = await readFile(new URL('../.generated/game.js', import.meta.url), 'utf8');
if (/<\/script/i.test(body)) throw new Error('Inline output contains a script closing tag');
await writeFile(html, original.slice(0, start + opening.length) + body + original.slice(end));
await copyFile(new URL('../.generated/movement.js', import.meta.url), new URL('../movement.js', import.meta.url));
