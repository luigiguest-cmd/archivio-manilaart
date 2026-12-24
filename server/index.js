'use strict';

const { isNew } = require('./db');
const { ensureAdmin } = require('./auth');
const adminApi = require('./routes/admin');
const { app } = require('./app');

const PORT = Number(process.env.PORT) || 3000;

ensureAdmin();
if (isNew && process.env.SEED_DEMO !== '0') {
  require('./seed/demo').seed({ quiet: false });
}
adminApi.cleanupOrphans();
setInterval(adminApi.cleanupOrphans, 6 * 3600e3).unref();

app.listen(PORT, () => {
  console.log(`  Archivio in ascolto su http://localhost:${PORT}  ·  admin: http://localhost:${PORT}/admin`);
});
