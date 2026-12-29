import type { Privilege, Rule } from '../../src/company.ts';

const read: Privilege[] = ['select'];
const write: Privilege[] = ['select', 'insert', 'update', 'delete'];

/**
 * Tables only the Administrator role can reach: password hashes and card
 * numbers.
 */
export const restrictedTables = [
    'person.password',
    'sales.creditcard',
    'sales.personcreditcard',
];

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
        {
            database: 'warehouse',
            schema: 'public',
            tables: [
                'factworkorder',
                'factpurchaseorder',
                'factproductinventory',
                'factinternetsales',
                'factresellersales',
                'dimvendor',
                'dimproduct',
                'dimproductsubcategory',
                'dimproductcategory',
                'dimdate',
            ],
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
        {
            database: 'warehouse',
            schema: 'public',
            tables: [
                'factpurchaseorder',
                'factproductinventory',
                'factinternetsales',
                'factresellersales',
                'dimvendor',
                'dimproduct',
                'dimproductsubcategory',
                'dimproductcategory',
                'dimdate',
            ],
            privileges: read,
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
