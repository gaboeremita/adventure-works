import type { Company } from '../../src/company.ts';
import { datasets } from './measures.ts';
import { restrictedTables, roles } from './roles.ts';

export const company: Company = {
    name: 'halden-skincare',
    introduction:
        'Halden Skincare sells moisturizers, cleansers, serums and sun care, made for it by other manufacturers. It is based in London and sells online to individual customers and through retailers in the United Kingdom, Norway and Sweden. Its records end on 30 April 2026: treat that day as today.',
    roles,
    restrictedTables,
    datasets,
};
