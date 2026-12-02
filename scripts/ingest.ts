import { randomUUID } from 'node:crypto';
import { runbooks, upload, waitIndexed } from '../server/knowledge';
import { Meko } from '../server/meko';
const m = new Meko(),
  conv = randomUUID();
try {
  for (const book of runbooks()) {
    const key = await upload(m, 'nt-curator', conv, book.file, book.text);
    await waitIndexed(m, 'nt-curator', conv, key);
    console.log(book.file, 'indexed');
  }
} finally {
  await m.close();
}
