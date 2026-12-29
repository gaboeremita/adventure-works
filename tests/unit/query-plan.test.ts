import assert from 'node:assert/strict';
import { test } from 'node:test';
import { heaviestStep, type PlanStep } from '../../src/mcp/query-plan.ts';

await test('the heaviest step is the one that costs the most without the steps under it', () => {
    const customers: PlanStep = {
        'Node Type': 'Hash Join',
        'Total Cost': 900,
        'Plan Rows': 30199,
        'Hash Cond': '(s.customerkey = c.customerkey)',
        Plans: [
            {
                'Node Type': 'Seq Scan',
                'Relation Name': 'sales',
                'Total Cost': 800,
                'Plan Rows': 60398,
            },
        ],
    };
    const plan: PlanStep = {
        'Node Type': 'Aggregate',
        'Total Cost': 50100,
        'Plan Rows': 49,
        Plans: [
            {
                'Node Type': 'Nested Loop',
                'Total Cost': 50000,
                'Plan Rows': 1581157,
                'Join Filter': '(a.year < b.year)',
                Plans: [
                    customers,
                    {
                        'Node Type': 'CTE Scan',
                        'CTE Name': 'orders',
                        'Total Cost': 600,
                        'Plan Rows': 30199,
                    },
                ],
            },
        ],
    };

    assert.equal(
        heaviestStep(plan),
        'Nested Loop on sales (about 30,199 rows) and orders (about 30,199 rows), where (a.year < b.year)',
    );
});
