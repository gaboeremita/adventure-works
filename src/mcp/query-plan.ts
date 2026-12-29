import { randomUUID } from 'node:crypto';
import type pg from 'pg';

/**
 * A step of the plan EXPLAIN gives as JSON, with the steps it takes rows from.
 */
export interface PlanStep {
    'Node Type': string;
    'Total Cost': number;
    'Plan Rows': number;
    'Relation Name'?: string;
    'CTE Name'?: string;
    'Join Filter'?: string;
    'Hash Cond'?: string;
    'Merge Cond'?: string;
    Filter?: string;
    Plans?: PlanStep[];
}

/**
 * The plan PostgreSQL makes for a statement, which it doesn't run.
 */
export async function planOf(
    connection: pg.Client,
    sql: string,
): Promise<PlanStep> {
    const { rows } = await connection.query<{
        'QUERY PLAN': [{ Plan: PlanStep }];
    }>({
        name: `plan_${randomUUID()}`,
        text: `EXPLAIN (FORMAT JSON) ${sql}`,
    });

    return rows[0]!['QUERY PLAN'][0].Plan;
}

/**
 * Describes the step of a plan that PostgreSQL expects to cost the most by
 * itself, without the steps it takes rows from.
 */
export function heaviestStep(plan: PlanStep): string {
    const step = allSteps(plan).reduce((heaviest, candidate) =>
        ownCost(candidate) > ownCost(heaviest) ? candidate : heaviest,
    );
    const inputs = (step.Plans ?? [step]).map(
        (input) =>
            `${sourceOf(input)} (about ${count(input['Plan Rows'])} rows)`,
    );
    const condition =
        step['Join Filter'] ??
        step['Hash Cond'] ??
        step['Merge Cond'] ??
        step.Filter;

    return `${step['Node Type']} on ${inputs.join(' and ')}${condition ? `, where ${condition}` : ''}`;
}

function allSteps(step: PlanStep): PlanStep[] {
    return [step, ...(step.Plans ?? []).flatMap(allSteps)];
}

function ownCost(step: PlanStep): number {
    return (step.Plans ?? []).reduce(
        (cost, input) => cost - input['Total Cost'],
        step['Total Cost'],
    );
}

/**
 * The tables and named subqueries a step's rows come from.
 */
function sourceOf(step: PlanStep): string {
    const names = allSteps(step)
        .map((each) => each['Relation Name'] ?? each['CTE Name'])
        .filter((name) => name !== undefined);

    return [...new Set(names)].join(' + ') || step['Node Type'];
}

function count(rows: number): string {
    return rows.toLocaleString('en');
}
