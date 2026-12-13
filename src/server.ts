import { createApp } from './app.ts';
import { startSchedule } from './console/kernel.ts';
import { createPool, setting } from './database/connection.ts';
import { runMigrations } from './database/migrate.ts';

const port = Number(process.env.PORT ?? 3000);

await runMigrations();

createApp({ pool: createPool(setting('DB_MCP_DATABASE')) }).listen(port, () => {
    console.log(`Adventure Works app listening on port ${port}`);
});

startSchedule();
