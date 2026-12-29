import { createApp } from './app.ts';
import { loadCompany } from './company.ts';
import { startSchedule } from './console/kernel.ts';
import { createPool, setting } from './database/connection.ts';
import { runMigrations } from './database/migrate.ts';

const company = await loadCompany();
const port = Number(process.env.PORT ?? 3000);

await runMigrations();

createApp({ pool: createPool(setting('DB_MCP_DATABASE')), company }).listen(
    port,
    () => {
        console.log(`The ${company.name} server is listening on port ${port}`);
    },
);

startSchedule();
