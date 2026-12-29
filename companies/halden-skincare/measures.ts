import {
    calendarSplits,
    type Dataset,
    type Split,
} from '../../src/mcp/measures.ts';

/**
 * The splits sales and their budget share, so both can be compared.
 */
const sharedSplits: Record<string, Split> = {
    channel: { description: 'online or retail', sql: 's.channel' },
    market: {
        description: 'United Kingdom, Norway or Sweden',
        sql: 'm.name',
        joins: ['market'],
    },
    category: {
        description: 'Moisturizers, Cleansers, Serums or Sun care',
        sql: 'p.category',
        joins: ['product'],
    },
    product: {
        description: 'Such as Barrier Cream',
        sql: 'p.name',
        joins: ['product'],
    },
};

const sharedJoins = {
    market: 'dim_market AS m ON m.market_key = s.market_key',
    product: 'dim_product AS p ON p.product_key = s.product_key',
};

/**
 * Joins the exchange rate of a row's month and gives what one unit of its
 * currency is worth in pounds, which has no rate of its own.
 */
function rateOf(table: string, month: string): { join: string; rate: string } {
    return {
        join: `LEFT JOIN fact_exchange_rate AS x ON x.month = ${month} AND x.currency = ${table}.currency`,
        rate: `CASE WHEN ${table}.currency = 'GBP' THEN 1 ELSE x.gbp_per_unit END`,
    };
}

const sale = rateOf('f', "date_trunc('month', f.date)");
const budget = rateOf('b', 'b.month');

/**
 * The income statement of one scenario, in pounds. Amounts are signed by what
 * they do to the result before tax, so every part of it adds up. Months after
 * the last exchange rate use that one.
 */
function finance(
    scenario: 'Actual' | 'Budget' | 'Forecast',
    description: string,
): Dataset {
    const total = (lines: string[]): string =>
        `sum(s.amount) FILTER (WHERE s.line IN (${lines.map((line) => `'${line}'`).join(', ')}))`;
    const netSales = total(['Net sales']);
    const grossProfit = total(['Net sales', 'Cost of goods sold']);

    return {
        description: `${description} In pounds at the average exchange rate of each month, and at the last known one for the months after it. Amounts count on the first day of their month, so ask for whole months. Head office pays the London office and warehouse, so the United Kingdom looks better than the other markets.`,
        from: `(
    WITH RECURSIVE account AS (
        SELECT account_key, name, name AS line, CASE name WHEN 'Units sold' THEN 0 WHEN 'Net sales' THEN 1 ELSE -1 END AS sign
        FROM dim_account WHERE name IN ('Net sales', 'Cost of goods sold', 'Operating expenses', 'Units sold')
        UNION ALL
        SELECT child.account_key, child.name, line, account.sign * child.sign
        FROM account JOIN dim_account AS child ON child.parent_key = account.account_key
    )
    SELECT f.month, f.market_key, account.name AS account, account.line,
        f.amount * account.sign * CASE WHEN f.currency = 'GBP' THEN 1 ELSE x.gbp_per_unit END AS amount,
        CASE WHEN account.line = 'Units sold' THEN f.amount END AS units
    FROM fact_finance AS f
    JOIN account USING (account_key)
    LEFT JOIN fact_exchange_rate AS x ON x.currency = f.currency
        AND x.month = least(f.month, (SELECT max(month) FROM fact_exchange_rate))
    WHERE scenario = '${scenario}'
) AS s`,
        date: 's.month',
        joins: { market: sharedJoins.market },
        measures: {
            net_sales: {
                description: 'Sales after discounts, minus returns.',
                sql: `round(${netSales}, 2)`,
                addsUp: true,
            },
            cost_of_goods_sold: {
                description: 'Cost of the products sold.',
                sql: `round(-${total(['Cost of goods sold'])}, 2)`,
                addsUp: true,
            },
            gross_profit: {
                description: 'Net sales minus the cost of the products sold.',
                sql: `round(${grossProfit}, 2)`,
                addsUp: true,
            },
            gross_margin: {
                description: 'Gross profit as a percentage of net sales.',
                sql: `round(100 * ${grossProfit} / nullif(${netSales}, 0), 2)`,
                addsUp: false,
            },
            operating_expenses: {
                description:
                    'Wages and salaries, marketing, research, premises, delivery and other expenses. Money received back lowers them.',
                sql: `round(-${total(['Operating expenses'])}, 2)`,
                addsUp: true,
            },
            result_before_tax: {
                description:
                    'Gross profit minus operating expenses. Split by line or account, it gives what each one adds to it or takes from it.',
                sql: 'round(sum(s.amount), 2)',
                addsUp: true,
            },
            units_sold: {
                description: 'Units of products sold.',
                sql: 'sum(s.units)',
                addsUp: true,
            },
        },
        splits: {
            ...calendarSplits('s.month'),
            market: {
                description:
                    'United Kingdom, Norway, Sweden, or Head office, which sells nothing',
                sql: 'm.name',
                joins: ['market'],
            },
            line: {
                description:
                    'Net sales, Cost of goods sold, Operating expenses, or Units sold, which has no money',
                sql: 's.line',
            },
            account: {
                description:
                    'Such as Wages and salaries. For the expenses alone, filter line by Operating expenses',
                sql: 's.account',
            },
        },
    };
}

/**
 * The measures of the Definitions in `knowledge`, in pounds.
 */
export const datasets: Record<string, Dataset> = {
    sales: {
        description:
            'Online and retail sales, in pounds at the average exchange rate of each month. A sale counts on the day of the order, and a return on the day the product comes back. Only online customers return products, unless they arrive damaged. The budget plans sales before returns, so compare it with sales.',
        from: `(
    SELECT f.date AS counted_on, f.order_id, f.market_key, f.channel, f.product_key, f.customer_key, f.employee_key, f.units,
        f.list_amount * ${sale.rate} AS list_gbp, f.discount_amount * ${sale.rate} AS discount_gbp,
        f.sales_gbp, f.cost_gbp, 0 AS refund_gbp
    FROM fact_sales AS f
    ${sale.join}
    UNION ALL
    SELECT returned_on, NULL, market_key, channel, product_key, customer_key, employee_key, 0, 0, 0, 0, 0, refund_gbp
    FROM fact_sales
    WHERE returned_on IS NOT NULL
) AS s`,
        date: 's.counted_on',
        joins: {
            ...sharedJoins,
            customer: 'dim_customer AS c ON c.customer_key = s.customer_key',
            employee: 'dim_employee AS e ON e.employee_key = s.employee_key',
        },
        measures: {
            sales: {
                description:
                    'Sales after discounts and without VAT, before returns.',
                sql: 'round(sum(s.sales_gbp), 2)',
                addsUp: true,
            },
            returns: {
                description: 'Refunds for returned products.',
                sql: 'round(sum(s.refund_gbp), 2)',
                addsUp: true,
            },
            net_sales: {
                description: 'Sales minus returns.',
                sql: 'round(sum(s.sales_gbp - s.refund_gbp), 2)',
                addsUp: true,
            },
            sales_before_discounts: {
                description: 'Sales at the price list.',
                sql: 'round(sum(s.list_gbp), 2)',
                addsUp: true,
            },
            discounts: {
                description: 'The part of the list price that is not charged.',
                sql: 'round(sum(s.discount_gbp), 2)',
                addsUp: true,
            },
            discount_rate: {
                description:
                    'Discounts as a percentage of sales before discounts.',
                sql: 'round(100 * sum(s.discount_gbp) / nullif(sum(s.list_gbp), 0), 2)',
                addsUp: false,
            },
            units: {
                description: 'Units sold, before returns.',
                sql: 'sum(s.units)',
                addsUp: true,
            },
            orders: {
                description:
                    'Number of orders. One with several products counts once in each.',
                sql: 'count(DISTINCT s.order_id)',
                addsUp: false,
            },
            customers: {
                description: 'Retailers and online customers who ordered.',
                sql: 'count(DISTINCT s.customer_key) FILTER (WHERE s.order_id IS NOT NULL)',
                addsUp: false,
            },
            cost: {
                description: 'Cost of the units sold.',
                sql: 'round(sum(s.cost_gbp), 2)',
                addsUp: true,
            },
            margin: {
                description:
                    'Margin of a product or customer: sales minus cost. It leaves returns out.',
                sql: 'round(sum(s.sales_gbp - s.cost_gbp), 2)',
                addsUp: true,
            },
            margin_percentage: {
                description: 'Margin as a percentage of sales.',
                sql: 'round(100 * sum(s.sales_gbp - s.cost_gbp) / nullif(sum(s.sales_gbp), 0), 2)',
                addsUp: false,
            },
            gross_profit: {
                description: 'Net sales minus cost.',
                sql: 'round(sum(s.sales_gbp - s.refund_gbp - s.cost_gbp), 2)',
                addsUp: true,
            },
            gross_margin: {
                description: 'Gross profit as a percentage of net sales.',
                sql: 'round(100 * sum(s.sales_gbp - s.refund_gbp - s.cost_gbp) / nullif(sum(s.sales_gbp - s.refund_gbp), 0), 2)',
                addsUp: false,
            },
            sales_below_cost: {
                description:
                    'Sales of the order lines sold, after the discount, for less than the product cost that day.',
                sql: 'round(coalesce(sum(s.sales_gbp) FILTER (WHERE s.sales_gbp < s.cost_gbp), 0), 2)',
                addsUp: true,
            },
        },
        splits: {
            ...calendarSplits('s.counted_on'),
            ...sharedSplits,
            customer: {
                description:
                    'Retailer or online customer. The number is their customer_key',
                id: 's.customer_key',
                sql: 'c.name',
                joins: ['customer'],
            },
            seller: {
                description:
                    'Seller of a retail order. Empty for online sales. The number is their employee_key',
                id: 's.employee_key',
                sql: 'e.name',
                joins: ['employee'],
            },
        },
    },
    sales_budget: {
        description:
            'Planned sales before returns, by month, in pounds at the average exchange rate of each month. It counts on the first day of the month, so ask for whole months. It ends with the last month that has an exchange rate. For the budget of later months, query fact_sales_budget in each currency.',
        from: `(
    SELECT b.*, b.sales_amount * ${budget.rate} AS sales_gbp, b.cost_amount * ${budget.rate} AS cost_gbp
    FROM fact_sales_budget AS b
    ${budget.join}
    WHERE b.month IN (SELECT month FROM fact_exchange_rate)
) AS s`,
        date: 's.month',
        joins: sharedJoins,
        measures: {
            planned_sales: {
                description: 'Planned sales after discounts, before returns.',
                sql: 'round(sum(s.sales_gbp), 2)',
                addsUp: true,
            },
            planned_units: {
                description: 'Planned units.',
                sql: 'sum(s.units)',
                addsUp: true,
            },
            planned_cost: {
                description: 'Planned cost of the units.',
                sql: 'round(sum(s.cost_gbp), 2)',
                addsUp: true,
            },
        },
        splits: { ...calendarSplits('s.month'), ...sharedSplits },
    },
    finance: finance(
        'Actual',
        'What the finance accounts recorded, by month. Their sales, returns and costs agree with the sales dataset.',
    ),
    finance_budget: finance(
        'Budget',
        'The budget approved for the year, with the same measures and splits as finance.',
    ),
    finance_forecast: finance(
        'Forecast',
        'What Finance now expects for the current year: closed months as they happened, and the rest as expected. It has the same measures and splits as finance.',
    ),
    purchases: {
        description:
            'Orders to manufacturers, in pounds, each for one product. They count on the day they were expected to arrive.',
        from: 'fact_purchase AS s',
        date: 's.expected_on',
        joins: {
            product: sharedJoins.product,
            supplier: 'dim_supplier AS u ON u.supplier_key = s.supplier_key',
        },
        measures: {
            purchase_orders: {
                description: 'Number of orders.',
                sql: 'count(*)',
                addsUp: true,
            },
            late_orders: {
                description:
                    'Orders that arrived after the day they were expected.',
                sql: 'count(*) FILTER (WHERE s.received_on > s.expected_on)',
                addsUp: true,
            },
            orders_not_received: {
                description: 'Orders without a day of arrival in the records.',
                sql: 'count(*) FILTER (WHERE s.received_on IS NULL)',
                addsUp: true,
            },
            on_time_rate: {
                description:
                    'Of the orders that arrived, the percentage that did so on the day they were expected or before it.',
                sql: 'round(100.0 * count(*) FILTER (WHERE s.received_on <= s.expected_on) / nullif(count(s.received_on), 0), 2)',
                addsUp: false,
            },
            longest_delay: {
                description: 'Days late of the order that arrived the latest.',
                sql: 'max(greatest(s.received_on - s.expected_on, 0))',
                addsUp: false,
            },
            units: {
                description: 'Units ordered.',
                sql: 'sum(s.units)',
                addsUp: true,
            },
            purchase_cost: {
                description: 'Cost of the units ordered.',
                sql: 'round(sum(s.cost_gbp), 2)',
                addsUp: true,
            },
        },
        splits: {
            ...calendarSplits('s.expected_on'),
            category: sharedSplits.category!,
            product: sharedSplits.product!,
            supplier: {
                description: 'Manufacturer',
                sql: 'u.name',
                joins: ['supplier'],
            },
        },
    },
    stock: {
        description:
            'Stock in the warehouse at the end of each month, at its cost in pounds. For the units received and sold in each month, query fact_stock.',
        from: `(
    SELECT *, CASE WHEN count(*) OVER earlier = 12 THEN sum(units_sold) OVER earlier END AS units_sold_in_a_year
    FROM fact_stock WHERE counted_on >= '2023-01-01'
    WINDOW earlier AS (PARTITION BY product_key ORDER BY counted_on ROWS 11 PRECEDING)
) AS s`,
        date: 's.counted_on',
        isBalance: true,
        joins: { product: sharedJoins.product },
        measures: {
            stock_units: {
                description: 'Units in stock.',
                sql: 'sum(s.units)',
                addsUp: true,
            },
            stock_value: {
                description: 'Cost of the units in stock.',
                sql: 'round(sum(s.value_gbp), 2)',
                addsUp: true,
            },
            months_of_stock: {
                description:
                    'Units in stock divided by the average units sold in a month over the last 12 months. The goal is for every product, so split it by product. Empty before December 2023.',
                sql: 'round(12.0 * sum(s.units) / nullif(sum(s.units_sold_in_a_year), 0), 1)',
                addsUp: false,
            },
        },
        splits: {
            ...calendarSplits('s.counted_on'),
            category: sharedSplits.category!,
            product: sharedSplits.product!,
        },
    },
};
