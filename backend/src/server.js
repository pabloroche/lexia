import { createApp } from './app.js';

const port = Number(process.env.PORT || 3001);
const app = await createApp({ dataDir: process.env.DATA_DIR || './data' });
app.listen(port, () => {
  console.log(`[lexia] Backend escuchando en http://localhost:${port} (BD: ${app.locals.db.kind})`);
  console.log('[lexia] Demo: demo@lexia.es / Lexia2026!');
});
