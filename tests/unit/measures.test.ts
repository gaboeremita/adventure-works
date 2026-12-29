import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
    calendarSplits,
    type Dataset,
    measuresSql,
} from '../../src/mcp/measures.ts';

const sales: Dataset = {
    description: 'Sales.',
    from: 'fact_sales AS s',
    date: 's.date',
    joins: {
        product: 'dim_product AS p ON p.id = s.product_id',
        customer: 'dim_customer AS c ON c.id = s.customer_id',
    },
    measures: {
        amount: { description: 'Amount.', sql: 'sum(s.amount)', addsUp: true },
    },
    splits: {
        category: { description: '', sql: 'p.category', joins: ['product'] },
        customer: {
            description: '',
            id: 's.customer_id',
            sql: 'c.name',
            joins: ['customer'],
        },
    },
};

await test('a request joins only what it needs, keeps customers with the same name apart and escapes its values', () => {
    assert.equal(
        measuresSql(sales, {
            measures: ['amount'],
            splits: ['customer'],
            filters: [{ split: 'customer', values: ['1', "2') OR ('1"] }],
            from: '2026-01-01',
            to: '2026-03-31',
            order: { measure: 'amount', direction: 'largest first' },
        }),
        `SELECT s.customer_id AS customer_id,
    c.name AS customer,
    sum(s.amount) AS amount
FROM fact_sales AS s
LEFT JOIN dim_customer AS c ON c.id = s.customer_id
WHERE s.date >= DATE '2026-01-01'
    AND s.date < DATE '2026-03-31' + 1
    AND s.customer_id IN ('1', '2'') OR (''1')
GROUP BY 1, 2
ORDER BY amount DESC NULLS LAST, 1, 2`,
    );
});

await test('a balance keeps the last day counted in each period, also of the periods it is filtered by', () => {
    const stock: Dataset = {
        description: 'Stock.',
        from: 'fact_stock AS s',
        date: 's.date',
        isBalance: true,
        joins: {},
        measures: {
            units: { description: 'Units.', sql: 'sum(s.units)', addsUp: true },
        },
        splits: {
            ...calendarSplits('s.date'),
            shop: { description: '', sql: 's.shop' },
        },
    };

    assert.equal(
        measuresSql(stock, {
            measures: ['units'],
            splits: ['calendar_quarter'],
            filters: [
                { split: 'calendar_year', values: ['2026'] },
                { split: 'shop', values: ['North'] },
            ],
            to: '2026-05-31',
        }),
        `SELECT to_char(s.date, 'YYYY-"Q"Q') AS calendar_quarter,
    sum(s.units) AS units
FROM fact_stock AS s
WHERE s.date < DATE '2026-05-31' + 1
    AND to_char(s.date, 'YYYY') IN ('2026')
    AND s.shop IN ('North')
    AND s.date IN (
    SELECT max(s.date)
    FROM fact_stock AS s
    WHERE s.date < DATE '2026-05-31' + 1 AND to_char(s.date, 'YYYY') IN ('2026')
    GROUP BY to_char(s.date, 'YYYY-"Q"Q')
)
GROUP BY 1
ORDER BY 1`,
    );
});

await test('a name outside the dataset is refused with the ones it has', () => {
    assert.throws(
        () => measuresSql(sales, { measures: ['amount; DROP TABLE sales'] }),
        /no measure called amount; DROP TABLE sales\. Choose from: amount\./,
    );
});
