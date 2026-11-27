import path from 'node:path';
import { openVaultDatabase } from './db';
import { createApp } from './app';

const port = Number(process.env.PORT || 3001);
const dbPath =
  process.env.DB_PATH || path.join(process.cwd(), 'data', 'sanctuary-private-vault.sqlite');
const staticDir = path.join(process.cwd(), 'dist');

const db = openVaultDatabase(dbPath);
const app = createApp(db, { staticDir });

app.listen(port, () => {
  console.log(`Routify server listening on http://localhost:${port}`);
});
