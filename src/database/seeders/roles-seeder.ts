import type { CompanyDatabase } from '../company-databases.ts';
import { withTransaction } from '../connection.ts';
import { createDatabaseRoles } from '../database-roles.ts';
import { applyRoleGrants } from '../../roles/role-grants.ts';
import { appPermissions } from './app-permissions-seeder.ts';
import { Seeder } from './seeder.ts';

type Privilege = 'select' | 'insert' | 'update' | 'delete';

/**
 * Which permissions a rule gives: the privileges on the named tables of a
 * schema, on every table of a schema when no tables are named, or on every
 * table of the database when no schema is named.
 */
interface Rule {
    database: CompanyDatabase;
    schema?: string;
    tables?: string[];
    privileges: Privilege[];
}

const read: Privilege[] = ['select'];
const write: Privilege[] = ['select', 'insert', 'update', 'delete'];

/**
 * Tables only the Administrator role can reach: password hashes and card
 * numbers.
 */
const restrictedTables = [
    'person.password',
    'sales.creditcard',
    'sales.personcreditcard',
];

/**
 * The app permissions of each role. The Administrator and Executive assistant
 * roles have every one; the others can read email, the calendar and Slack.
 */
const everyAppPermission = Object.keys(appPermissions);
const readAppPermissions = ['email.read', 'calendar.read', 'slack.read'];

const roleAppPermissions: Record<string, string[]> = {
    Administrator: everyAppPermission,
    'Executive assistant': everyAppPermission,
};

/**
 * The database permissions of each role. A permission to insert, update or
 * delete lets an assistant ask for that change; it runs only once approved.
 */
const roles: Record<string, Rule[]> = {
    Administrator: [
        { database: 'operational', privileges: write },
        { database: 'warehouse', privileges: read },
    ],
    Analyst: [{ database: 'warehouse', privileges: read }],
    'Executive assistant': [
        { database: 'operational', privileges: write },
        { database: 'warehouse', privileges: read },
    ],
    'Human resources': [
        {
            database: 'operational',
            schema: 'humanresources',
            privileges: write,
        },
        { database: 'operational', schema: 'person', privileges: write },
        {
            database: 'operational',
            schema: 'sales',
            tables: ['salesperson', 'salesterritory', 'salesterritoryhistory'],
            privileges: read,
        },
        {
            database: 'warehouse',
            schema: 'public',
            tables: ['dimemployee', 'dimdepartmentgroup'],
            privileges: read,
        },
    ],
    Finance: [
        {
            database: 'warehouse',
            schema: 'public',
            tables: [
                'factfinance',
                'dimaccount',
                'dimorganization',
                'dimdepartmentgroup',
                'dimscenario',
                'factcurrencyrate',
                'dimcurrency',
                'dimdate',
                'factinternetsales',
                'factresellersales',
                'dimproduct',
                'dimproductsubcategory',
                'dimproductcategory',
                'dimsalesterritory',
            ],
            privileges: read,
        },
        {
            database: 'operational',
            schema: 'sales',
            tables: ['salesorderheader', 'salesorderdetail'],
            privileges: read,
        },
        {
            database: 'operational',
            schema: 'sales',
            tables: [
                'currencyrate',
                'currency',
                'countryregioncurrency',
                'salestaxrate',
            ],
            privileges: ['select', 'insert', 'update'],
        },
        {
            database: 'operational',
            schema: 'purchasing',
            tables: ['purchaseorderheader', 'purchaseorderdetail', 'vendor'],
            privileges: read,
        },
        {
            database: 'operational',
            schema: 'production',
            tables: ['product', 'productcosthistory'],
            privileges: read,
        },
    ],
    Operations: [
        { database: 'operational', schema: 'production', privileges: write },
        { database: 'operational', schema: 'purchasing', privileges: read },
        {
            database: 'operational',
            schema: 'sales',
            tables: ['salesorderheader', 'salesorderdetail'],
            privileges: read,
        },
    ],
    Purchasing: [
        { database: 'operational', schema: 'purchasing', privileges: write },
        {
            database: 'operational',
            schema: 'production',
            tables: [
                'product',
                'unitmeasure',
                'productinventory',
                'location',
                'billofmaterials',
                'workorder',
            ],
            privileges: read,
        },
        {
            database: 'operational',
            schema: 'person',
            tables: [
                'contacttype',
                'addresstype',
                'phonenumbertype',
                'stateprovince',
                'countryregion',
            ],
            privileges: read,
        },
        {
            database: 'operational',
            schema: 'person',
            tables: [
                'businessentity',
                'businessentityaddress',
                'businessentitycontact',
                'person',
                'emailaddress',
                'personphone',
                'address',
            ],
            privileges: ['select', 'insert'],
        },
    ],
    Sales: [
        { database: 'operational', schema: 'sales', privileges: read },
        { database: 'operational', schema: 'person', privileges: read },
        {
            database: 'operational',
            schema: 'production',
            tables: [
                'product',
                'productsubcategory',
                'productcategory',
                'productmodel',
                'productinventory',
                'productlistpricehistory',
            ],
            privileges: read,
        },
        {
            database: 'operational',
            schema: 'sales',
            tables: [
                'salesorderheader',
                'salesorderdetail',
                'salesorderheadersalesreason',
                'customer',
                'store',
                'salespersonquotahistory',
            ],
            privileges: ['insert', 'update'],
        },
        {
            database: 'operational',
            schema: 'sales',
            tables: ['salesorderdetail'],
            privileges: ['delete'],
        },
        {
            database: 'operational',
            schema: 'person',
            tables: [
                'businessentity',
                'businessentityaddress',
                'businessentitycontact',
                'person',
                'emailaddress',
                'personphone',
                'address',
            ],
            privileges: ['insert', 'update'],
        },
        {
            database: 'warehouse',
            schema: 'public',
            tables: [
                'factinternetsales',
                'factinternetsalesreason',
                'factresellersales',
                'factsalesquota',
                'dimcustomer',
                'dimreseller',
                'dimsalesterritory',
                'dimgeography',
                'dimemployee',
                'dimproduct',
                'dimproductsubcategory',
                'dimproductcategory',
                'dimpromotion',
                'dimsalesreason',
                'dimcurrency',
                'dimdate',
            ],
            privileges: read,
        },
    ],
    'Customer service': [
        {
            database: 'operational',
            schema: 'sales',
            tables: ['customer', 'salesorderheader', 'salesorderdetail'],
            privileges: read,
        },
        {
            database: 'operational',
            schema: 'sales',
            tables: ['customer', 'salesorderheader'],
            privileges: ['update'],
        },
        { database: 'operational', schema: 'person', privileges: read },
        {
            database: 'operational',
            schema: 'person',
            tables: [
                'emailaddress',
                'personphone',
                'address',
                'businessentityaddress',
            ],
            privileges: ['insert', 'update'],
        },
        {
            database: 'operational',
            schema: 'production',
            tables: ['product', 'productsubcategory', 'productcategory'],
            privileges: read,
        },
        {
            database: 'operational',
            schema: 'purchasing',
            tables: ['shipmethod'],
            privileges: read,
        },
        {
            database: 'warehouse',
            schema: 'public',
            tables: ['factcallcenter', 'dimdate'],
            privileges: read,
        },
    ],
    Marketing: [
        {
            database: 'warehouse',
            schema: 'public',
            tables: [
                'factsurveyresponse',
                'factinternetsales',
                'factinternetsalesreason',
                'dimpromotion',
                'dimsalesreason',
                'dimcustomer',
                'dimgeography',
                'dimproduct',
                'dimproductsubcategory',
                'dimproductcategory',
                'dimdate',
            ],
            privileges: read,
        },
        {
            database: 'operational',
            schema: 'sales',
            tables: ['specialoffer', 'specialofferproduct'],
            privileges: ['select', 'insert', 'update'],
        },
        {
            database: 'operational',
            schema: 'sales',
            tables: ['specialofferproduct'],
            privileges: ['delete'],
        },
        {
            database: 'operational',
            schema: 'production',
            tables: [
                'product',
                'productsubcategory',
                'productcategory',
                'productmodel',
                'productdescription',
                'productmodelproductdescriptionculture',
                'culture',
                'productreview',
            ],
            privileges: read,
        },
        {
            database: 'operational',
            schema: 'production',
            tables: ['productdescription'],
            privileges: ['update'],
        },
    ],
};

/**
 * Adds the starting roles, each with its own database role, its database
 * permissions and its app permissions, then grants the database permissions in
 * the company databases. Needs DatabasePermissionsSeeder and
 * AppPermissionsSeeder to have run. Roles that already exist keep their
 * database role, and gain any permission listed here that they lack.
 */
export class RolesSeeder extends Seeder {
    async run(): Promise<void> {
        const databaseRoles = createDatabaseRoles();

        await withTransaction(this.pool, async (connection) => {
            for (const [name, rules] of Object.entries(roles)) {
                const existing = await connection.query<{ id: string }>(
                    'SELECT id FROM roles WHERE name = $1',
                    [name],
                );
                let roleId = existing.rows[0]?.id;

                if (!roleId) {
                    const databaseRole = databaseRoles.newName('role');
                    await databaseRoles.create(connection, databaseRole);
                    const created = await connection.query<{ id: string }>(
                        'INSERT INTO roles (name, database_role) VALUES ($1, $2) RETURNING id',
                        [name, databaseRole],
                    );
                    roleId = created.rows[0]!.id;
                }

                for (const rule of rules) {
                    await connection.query(
                        `INSERT INTO database_permission_role (database_permission_id, role_id)
                         SELECT id, $1 FROM database_permissions
                         WHERE database = $2
                           AND ($3::text IS NULL OR schema_name = $3)
                           AND ($4::text[] IS NULL OR table_name = ANY ($4))
                           AND privilege::text = ANY ($5)
                           AND ($6 OR schema_name || '.' || table_name <> ALL ($7))
                         ON CONFLICT DO NOTHING`,
                        [
                            roleId,
                            rule.database,
                            rule.schema ?? null,
                            rule.tables ?? null,
                            rule.privileges,
                            name === 'Administrator',
                            restrictedTables,
                        ],
                    );

                    const missing = await connection.query<{ name: string }>(
                        `SELECT wanted AS name
                         FROM unnest(coalesce($3::text[], ARRAY[coalesce($2, '*')])) AS wanted
                         WHERE NOT EXISTS (
                             SELECT 1 FROM database_permissions
                             WHERE database = $1
                               AND ($2::text IS NULL OR schema_name = $2)
                               AND ($3::text[] IS NULL OR table_name = wanted))`,
                        [
                            rule.database,
                            rule.schema ?? null,
                            rule.tables ?? null,
                        ],
                    );

                    if (missing.rows.length > 0) {
                        throw new Error(
                            `${name}: no permissions in the ${rule.database} database for ${missing.rows
                                .map((row) => row.name)
                                .join(
                                    ', ',
                                )}. Run DatabasePermissionsSeeder first.`,
                        );
                    }
                }

                await connection.query(
                    `INSERT INTO app_permission_role (app_permission_id, role_id)
                     SELECT id, $1 FROM app_permissions WHERE name = ANY ($2)
                     ON CONFLICT DO NOTHING`,
                    [roleId, roleAppPermissions[name] ?? readAppPermissions],
                );
            }
        });

        await applyRoleGrants(this.pool);
    }
}
