import { db, seed, startDb, stopDb } from '../server/db';
import { dbMode } from '../server/config';
try {
  await startDb();
  await seed();
  console.log(dbMode, (await db().query('SELECT count(*) AS customers FROM customers')).rows[0]);
} finally {
  await stopDb();
}
