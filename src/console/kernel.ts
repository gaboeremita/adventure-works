import { Cron } from 'croner';
import { createClientCommand } from './commands/create-client.ts';
import { createDatabases } from './commands/create-databases.ts';
import { loadWarehouse } from './commands/load-warehouse.ts';
import { migrateCommand } from './commands/migrate.ts';
import { seedCommand } from './commands/seed.ts';

/**
 * Every command that can be run by name with `npm run command <name>`,
 * followed by its arguments.
 */
export const commands: Record<string, (args: string[]) => Promise<void>> = {
    'create-databases': createDatabases,
    'load-warehouse': loadWarehouse,
    'create-client': createClientCommand,
    migrate: migrateCommand,
    seed: seedCommand,
};

/**
 * When each command runs, as a cron pattern in UTC.
 */
const schedule: Record<string, string> = {
    'load-warehouse': '0 2 * * *',
};

/**
 * Starts the schedule inside the running app. A run is skipped while the
 * previous run of the same command is still going.
 */
export function startSchedule(): Cron[] {
    return Object.entries(schedule).map(
        ([name, pattern]) =>
            new Cron(
                pattern,
                {
                    name,
                    timezone: 'UTC',
                    protect: true,
                    catch: (error) =>
                        console.error(
                            `Scheduled command ${name} failed:`,
                            error,
                        ),
                },
                () => runCommand(name, []),
            ),
    );
}

/**
 * Runs one command by name with its arguments and logs how long it took.
 */
export async function runCommand(name: string, args: string[]): Promise<void> {
    const command = commands[name];

    if (!command) {
        throw new Error(
            `Unknown command ${name}. Commands: ${Object.keys(commands).join(', ')}`,
        );
    }

    const startedAt = performance.now();
    console.log(`Running ${name}`);
    await command(args);
    console.log(
        `Finished ${name} in ${((performance.now() - startedAt) / 1000).toFixed(1)} s`,
    );
}
