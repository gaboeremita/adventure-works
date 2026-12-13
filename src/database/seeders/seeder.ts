import type pg from 'pg';

/**
 * A seeder class, as passed to `call`.
 */
export type SeederClass = new (pool: pg.Pool) => Seeder;

/**
 * Fills the MCP server database with data it needs to start with. A seeder can
 * run any number of times: it adds what is missing and leaves the rest alone.
 */
export abstract class Seeder {
    protected readonly pool: pg.Pool;

    constructor(pool: pg.Pool) {
        this.pool = pool;
    }

    abstract run(): Promise<void>;

    /**
     * Runs other seeders, in order.
     */
    protected async call(seeders: SeederClass[]): Promise<void> {
        for (const SeederToRun of seeders) {
            await new SeederToRun(this.pool).run();
            console.log(`Seeded ${SeederToRun.name}`);
        }
    }
}
