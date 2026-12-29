import type { Privilege, Rule } from '../../src/company.ts';

const read: Privilege[] = ['select'];
const write: Privilege[] = ['select', 'insert', 'update', 'delete'];

/**
 * Halden records no passwords or card numbers.
 */
export const restrictedTables: string[] = [];

/**
 * The database permissions of each role. A permission to insert, update or
 * delete lets an assistant ask for that change; it runs only once approved.
 */
export const roles: Record<string, Rule[]> = {
    Administrator: [
        { database: 'operational', privileges: write },
        { database: 'warehouse', privileges: read },
    ],
    Analyst: [{ database: 'warehouse', privileges: read }],
    'Executive assistant': [
        { database: 'operational', privileges: write },
        { database: 'warehouse', privileges: read },
    ],
    Finance: [
        { database: 'operational', privileges: read },
        { database: 'operational', schema: 'finance', privileges: write },
        { database: 'warehouse', privileges: read },
    ],
    Operations: [
        { database: 'operational', schema: 'products', privileges: read },
        { database: 'operational', schema: 'purchasing', privileges: write },
        {
            database: 'warehouse',
            schema: 'public',
            tables: [
                'fact_stock',
                'fact_purchase',
                'dim_supplier',
                'dim_product',
                'dim_date',
            ],
            privileges: read,
        },
    ],
    Sales: [
        { database: 'operational', schema: 'sales', privileges: write },
        { database: 'operational', schema: 'products', privileges: read },
        {
            database: 'warehouse',
            schema: 'public',
            tables: [
                'fact_sales',
                'fact_sales_budget',
                'fact_exchange_rate',
                'dim_customer',
                'dim_date',
                'dim_employee',
                'dim_market',
                'dim_product',
            ],
            privileges: read,
        },
    ],
};
