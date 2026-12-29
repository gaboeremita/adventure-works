import type { Company } from '../../src/company.ts';
import { datasets } from './measures.ts';
import { restrictedTables, roles } from './roles.ts';

export const company: Company = {
    name: 'adventure-works',
    introduction:
        'Adventure Works Cycles makes bicycles, parts, clothing and accessories, and sells them online to individual customers and through resellers (bike shops) in North America, Europe and Australia.',
    roles,
    restrictedTables,
    datasets,
};
