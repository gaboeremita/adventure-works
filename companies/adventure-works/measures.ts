import {
    calendarSplits,
    type Dataset,
    type Split,
} from '../../src/mcp/measures.ts';

const fiscalSplits: Record<string, Split> = {
    fiscal_quarter: {
        description:
            'Quarter of the fiscal year, such as 2026-Q1 for July to September 2025',
        sql: `d.fiscalyear || '-Q' || d.fiscalquarter`,
        joins: ['date'],
        isPeriod: true,
    },
    fiscal_year: {
        description:
            'From July to June, named after the year it ends, such as 2026',
        sql: 'd.fiscalyear',
        joins: ['date'],
        isPeriod: true,
    },
};

/**
 * The splits of what the company makes, buys and has in stock.
 */
const productSplits: Record<string, Split> = {
    kind: {
        description:
            'Product, which is sold, or Part, which is only used to make products',
        sql: `CASE WHEN p.finishedgoodsflag THEN 'Product' ELSE 'Part' END`,
        joins: ['product'],
    },
    category: {
        description:
            'Bikes, Components, Clothing or Accessories. Empty for parts',
        sql: 'pc.englishproductcategoryname',
        joins: ['product', 'subcategory', 'category'],
    },
    product: {
        description:
            'Each size and color of a product, such as Road-650 Red, 44, or each part',
        sql: 'p.englishproductname',
        joins: ['product'],
    },
};

const productJoins = {
    product: 'dimproduct AS p ON p.productkey = s.productkey',
    subcategory:
        'dimproductsubcategory AS ps ON ps.productsubcategorykey = p.productsubcategorykey',
    category:
        'dimproductcategory AS pc ON pc.productcategorykey = ps.productcategorykey',
};

const salesperson: Split = {
    description:
        'Employee who takes orders from resellers. Empty for online sales. The number is employeekey',
    id: 's.employeekey',
    sql: `e.firstname || ' ' || e.lastname`,
    joins: ['employee'],
};

const employeeJoin = 'dimemployee AS e ON e.employeekey = s.employeekey';

/**
 * The order lines of one channel, with the columns both channels have.
 */
function salesOf(channel: string, table: string, buyer: string): string {
    return `SELECT '${channel}' AS channel, salesordernumber, orderdate, orderdatekey, productkey, promotionkey, salesterritorykey,
        ${buyer}, orderquantity, extendedamount, discountamount, salesamount, totalproductcost
    FROM ${table}`;
}

const customerId = `coalesce('C' || s.customerkey, 'R' || s.resellerkey)`;

/**
 * The income statement of one scenario, in US dollars. Amounts are signed by
 * what they do to net income, so every part of it adds up. Months after the
 * last exchange rate use that one.
 */
function finance(
    scenario: 'Actual' | 'Budget' | 'Forecast',
    description: string,
): Dataset {
    const total = (lines: string[]): string =>
        `sum(s.amount) FILTER (WHERE s.line IN (${lines.map((line) => `'${line}'`).join(', ')}))`;
    const netSales = total(['Net Sales']);
    const grossMargin = total(['Net Sales', 'Total Cost of Sales']);

    return {
        description: `${description} In US dollars at the average exchange rate of each month, and at the last known one for the months after it. Amounts count on the first day of their month, so ask for whole months. They hold the full amount of every organization, also of those the company owns in part. The United Kingdom has no expenses recorded, and other organizations start recording theirs in different months: before comparing organizations or periods, ask for operating_expenses by organization and month.`,
        from: `(
    WITH RECURSIVE account AS (
        SELECT accountkey, accountdescription AS name, accountdescription AS line, NULL::text AS account_group,
            CASE accountdescription WHEN 'Units' THEN 0 WHEN 'Net Sales' THEN 1 WHEN 'Other Income and Expense' THEN 1 ELSE -1 END AS sign
        FROM dimaccount
        WHERE accountdescription IN ('Net Sales', 'Total Cost of Sales', 'Operating Expenses', 'Other Income and Expense', 'Taxes', 'Units')
        UNION ALL
        SELECT child.accountkey, child.accountdescription, line, coalesce(account_group, child.accountdescription),
            sign * CASE child.operator WHEN '-' THEN -1 ELSE 1 END
        FROM account JOIN dimaccount AS child ON child.parentaccountkey = account.accountkey
    ), rate AS (
        SELECT date_trunc('month', date) AS month, currencykey, avg(averagerate) AS per_dollar
        FROM factcurrencyrate GROUP BY 1, 2
    )
    SELECT date_trunc('month', f.date)::date AS month, f.datekey, f.organizationkey, f.departmentgroupkey,
        account.name AS account, account.line, coalesce(account_group, account.line) AS account_group,
        (f.amount * sign / CASE WHEN c.currencyalternatekey = 'USD' THEN 1 ELSE per_dollar END)::numeric AS amount,
        CASE WHEN account.line = 'Units' THEN f.amount::numeric END AS units
    FROM factfinance AS f
    JOIN dimscenario USING (scenariokey)
    JOIN account USING (accountkey)
    JOIN dimorganization AS o USING (organizationkey)
    JOIN dimcurrency AS c USING (currencykey)
    LEFT JOIN rate ON rate.currencykey = o.currencykey
        AND rate.month = least(date_trunc('month', f.date), (SELECT max(month) FROM rate))
    WHERE scenarioname = '${scenario}'
) AS s`,
        date: 's.month',
        joins: {
            date: 'dimdate AS d ON d.datekey = s.datekey',
            organization:
                'dimorganization AS o ON o.organizationkey = s.organizationkey',
            department:
                'dimdepartmentgroup AS g ON g.departmentgroupkey = s.departmentgroupkey',
        },
        measures: {
            net_sales: {
                description:
                    'Trade and intercompany sales, minus returns and discounts. Net sales in the sales dataset is a different figure.',
                sql: `round(${netSales}, 2)`,
                addsUp: true,
            },
            cost_of_sales: {
                description:
                    'Standard cost of the products sold, plus the variances from it.',
                sql: `round(-${total(['Total Cost of Sales'])}, 2)`,
                addsUp: true,
            },
            gross_margin: {
                description: 'Net sales minus cost of sales.',
                sql: `round(${grossMargin}, 2)`,
                addsUp: true,
            },
            gross_margin_percentage: {
                description: 'Gross margin as a percentage of net sales.',
                sql: `round(100 * ${grossMargin} / nullif(${netSales}, 0), 2)`,
                addsUp: false,
            },
            operating_expenses: {
                description:
                    'Costs of running the company, such as salaries, marketing, rent and depreciation.',
                sql: `round(-${total(['Operating Expenses'])}, 2)`,
                addsUp: true,
            },
            operating_profit: {
                description:
                    'Gross margin minus operating expenses. A loss is below zero.',
                sql: `round(${total(['Net Sales', 'Total Cost of Sales', 'Operating Expenses'])}, 2)`,
                addsUp: true,
            },
            net_income: {
                description:
                    'Operating profit, plus other income and expenses, minus taxes. Split by line, account_group or account, it gives what each one adds to it or takes from it.',
                sql: 'round(sum(s.amount), 2)',
                addsUp: true,
            },
            units_sold: {
                description: 'Units of products sold, from the Units account.',
                sql: 'sum(s.units)',
                addsUp: true,
            },
        },
        splits: {
            month: calendarSplits('s.month').month!,
            ...fiscalSplits,
            organization: {
                description:
                    'One of the five US divisions or the five countries, which match the sales territories',
                sql: 'o.organizationname',
                joins: ['organization'],
            },
            department: {
                description:
                    'Department group, for its expenses only: sales and their cost are all in Research and Development, so its profit means nothing',
                sql: 'g.departmentgroupname',
                joins: ['department'],
            },
            line: {
                description:
                    'Net Sales, Total Cost of Sales, Operating Expenses, Other Income and Expense, Taxes, or Units, which has no money',
                sql: 's.line',
            },
            account_group: {
                description:
                    'What each line is made of, such as Labor Expenses or Travel Expenses',
                sql: 's.account_group',
            },
            account: {
                description:
                    'Such as Salaries. For the expenses alone, filter line by Operating Expenses',
                sql: 's.account',
            },
        },
    };
}

/**
 * The measures of the KPI Definitions in `knowledge/analytics`, in US dollars.
 */
export const datasets: Record<string, Dataset> = {
    sales: {
        description:
            'Online and reseller sales, one row per order line, counted on the day of the order, in US dollars. Online customers pay the list price and resellers a wholesale price, so split prices, discounts and margins by channel. Reseller orders arrive in one or two batches a month, so judge their trend by quarter.',
        from: `(
    ${salesOf('online', 'factinternetsales', 'customerkey, NULL::integer AS resellerkey, NULL::integer AS employeekey')}
    UNION ALL
    ${salesOf('reseller', 'factresellersales', 'NULL, resellerkey, employeekey')}
) AS s`,
        date: 's.orderdate',
        joins: {
            date: 'dimdate AS d ON d.datekey = s.orderdatekey',
            ...productJoins,
            territory:
                'dimsalesterritory AS t ON t.salesterritorykey = s.salesterritorykey',
            customer: 'dimcustomer AS c ON c.customerkey = s.customerkey',
            reseller: 'dimreseller AS r ON r.resellerkey = s.resellerkey',
            employee: employeeJoin,
            promotion: 'dimpromotion AS sp ON sp.promotionkey = s.promotionkey',
        },
        measures: {
            net_sales: {
                description:
                    'What customers were charged for products after discounts, before tax and shipping. Net sales in the finance accounts is a different figure.',
                sql: 'round(sum(s.salesamount), 2)',
                addsUp: true,
            },
            sales_before_discounts: {
                description: 'Net sales plus the discounts given.',
                sql: 'round(sum(s.extendedamount), 2)',
                addsUp: true,
            },
            discounts: {
                description: 'Amount given as discounts.',
                sql: 'round(sum(s.discountamount), 2)',
                addsUp: true,
            },
            discount_rate: {
                description:
                    'Discounts as a percentage of sales before discounts.',
                sql: 'round(100 * sum(s.discountamount) / nullif(sum(s.extendedamount), 0), 2)',
                addsUp: false,
            },
            units: {
                description: 'Units sold.',
                sql: 'sum(s.orderquantity)',
                addsUp: true,
            },
            orders: {
                description:
                    'Number of orders. One with several products counts once in each.',
                sql: 'count(DISTINCT s.salesordernumber)',
                addsUp: false,
            },
            average_order_value: {
                description:
                    'Net sales divided by orders. Calculate it for each channel, because reseller orders are many times larger.',
                sql: 'round(sum(s.salesamount) / nullif(count(DISTINCT s.salesordernumber), 0), 2)',
                addsUp: false,
            },
            active_customers: {
                description:
                    'Individual customers and resellers with at least one order.',
                sql: `count(DISTINCT ${customerId})`,
                addsUp: false,
            },
            cost: {
                description:
                    'Standard cost of the units sold, on the order date.',
                sql: 'round(sum(s.totalproductcost), 2)',
                addsUp: true,
            },
            gross_margin: {
                description: 'Net sales minus cost.',
                sql: 'round(sum(s.salesamount - s.totalproductcost), 2)',
                addsUp: true,
            },
            gross_margin_percentage: {
                description: 'Gross margin as a percentage of net sales.',
                sql: 'round(100 * sum(s.salesamount - s.totalproductcost) / nullif(sum(s.salesamount), 0), 2)',
                addsUp: false,
            },
            sales_below_cost: {
                description:
                    'Net sales of the order lines sold for less than their standard cost.',
                sql: 'round(coalesce(sum(s.salesamount) FILTER (WHERE s.salesamount < s.totalproductcost), 0), 2)',
                addsUp: true,
            },
        },
        splits: {
            channel: { description: 'online or reseller', sql: 's.channel' },
            ...calendarSplits('s.orderdate'),
            ...fiscalSplits,
            category: {
                description: 'Bikes, Components, Clothing or Accessories',
                sql: 'pc.englishproductcategoryname',
                joins: ['product', 'subcategory', 'category'],
            },
            subcategory: {
                description: 'Such as Road Bikes or Helmets',
                sql: 'ps.englishproductsubcategoryname',
                joins: ['product', 'subcategory'],
            },
            model: {
                description:
                    'Products that differ only in size or color, such as Mountain-200',
                sql: 'p.modelname',
                joins: ['product'],
            },
            product: {
                description: 'Each size and color, such as Road-650 Red, 44',
                sql: 'p.englishproductname',
                joins: ['product'],
            },
            territory: {
                description:
                    'One of the ten sales territories: a US region or a country',
                sql: 't.salesterritoryregion',
                joins: ['territory'],
            },
            customer: {
                description:
                    'Individual customer or reseller. The number is C and their customerkey, or R and their resellerkey',
                id: customerId,
                sql: `coalesce(r.resellername, c.firstname || ' ' || c.lastname)`,
                joins: ['customer', 'reseller'],
            },
            salesperson,
            special_offer: {
                description:
                    'Offer that gave the discount. No Discount for lines without one',
                sql: 'sp.englishpromotionname',
                joins: ['promotion'],
            },
        },
    },
    sales_quotas: {
        description:
            'What each salesperson is expected to sell to resellers in a calendar quarter, in US dollars. A quota counts on the first day of its quarter, so ask for whole quarters. Quota attainment is the net sales of the reseller channel divided by the quota, for the same salespeople and quarters. For a team, divide the totals.',
        from: 'factsalesquota AS s',
        date: 's.date',
        joins: {
            date: 'dimdate AS d ON d.datekey = s.datekey',
            employee: employeeJoin,
        },
        measures: {
            quota: {
                description: 'Sales expected.',
                sql: 'round(sum(s.salesamountquota), 2)',
                addsUp: true,
            },
        },
        splits: {
            calendar_quarter: calendarSplits('s.date').calendar_quarter!,
            calendar_year: calendarSplits('s.date').calendar_year!,
            ...fiscalSplits,
            salesperson,
        },
    },
    finance: finance(
        'Actual',
        'What the finance accounts recorded, by month. They close later than the sales are recorded, so check recordsTo for the last closed month. Their sales agree with the sales dataset, before returns and discounts and without sales between organizations.',
    ),
    finance_budget: finance(
        'Budget',
        'The plan approved for the fiscal year, with the same measures and splits as finance. The difference with finance is the budget variance.',
    ),
    finance_forecast: finance(
        'Forecast',
        'What the company now expects for the current fiscal year: what happened in the closed months, and an adjusted budget for the rest. It has the same measures and splits as finance.',
    ),
    work_orders: {
        description:
            'Work orders to make a product, counted on the day they end, so open ones are left out. No work order starts after 27 September 2026: the ones that end in October 2026 are the last of the earlier ones, mostly late, so leave that month out of every comparison.',
        from: '(SELECT factworkorder.*, scrappedquantity * standardcost AS scrap_cost FROM factworkorder JOIN dimproduct USING (productkey)) AS s',
        date: 's.enddate',
        joins: {
            date: 'dimdate AS d ON d.datekey = s.enddatekey',
            ...productJoins,
        },
        measures: {
            work_orders: {
                description: 'Work orders that ended.',
                sql: 'count(*)',
                addsUp: true,
            },
            late_work_orders: {
                description: 'Work orders that ended after their due date.',
                sql: 'count(*) FILTER (WHERE s.enddate > s.duedate)',
                addsUp: true,
            },
            on_time_rate: {
                description:
                    'Percentage of work orders that ended on their due date or before it.',
                sql: 'round(100.0 * count(*) FILTER (WHERE s.enddate <= s.duedate) / nullif(count(*), 0), 2)',
                addsUp: false,
            },
            units_ordered: {
                description: 'Units the work orders had to make.',
                sql: 'sum(s.orderquantity)',
                addsUp: true,
            },
            units_scrapped: {
                description: 'Units that failed inspection and were scrapped.',
                sql: 'sum(s.scrappedquantity)',
                addsUp: true,
            },
            scrap_rate: {
                description:
                    'Units scrapped as a percentage of the units ordered.',
                sql: 'round(100.0 * sum(s.scrappedquantity) / nullif(sum(s.orderquantity), 0), 3)',
                addsUp: false,
            },
            scrap_cost: {
                description:
                    'Units scrapped at their current standard cost, in US dollars. It leaves out the units of units_scrapped_without_cost, so the real cost is higher.',
                sql: 'round(sum(s.scrap_cost), 2)',
                addsUp: true,
            },
            units_scrapped_without_cost: {
                description:
                    'Units scrapped of parts without a standard cost, whose cost is unknown.',
                sql: 'coalesce(sum(s.scrappedquantity) FILTER (WHERE s.scrap_cost = 0), 0)',
                addsUp: true,
            },
        },
        splits: {
            ...calendarSplits('s.enddate'),
            ...fiscalSplits,
            ...productSplits,
            scrap_reason: {
                description:
                    'Why units were scrapped. Empty for the work orders without scrap, so ask for units_scrapped or scrap_cost with it, and not for a rate',
                sql: 's.scrapreason',
            },
            recorded_steps: {
                description:
                    'yes or no: whether the records have the production steps of the work order, with their dates',
                sql: `CASE WHEN s.hasrecordedsteps THEN 'yes' ELSE 'no' END`,
            },
        },
    },
    purchases: {
        description:
            'Purchases from vendors, one row per order line, counted on the day of the order, in US dollars without tax and shipping. The records hold the day a delivery was expected and not the day it arrived, so they cannot show whether vendors deliver on time.',
        from: 'factpurchaseorder AS s',
        date: 's.orderdate',
        joins: {
            date: 'dimdate AS d ON d.datekey = s.orderdatekey',
            ...productJoins,
            vendor: 'dimvendor AS v ON v.vendorkey = s.vendorkey',
        },
        measures: {
            purchase_orders: {
                description:
                    'Number of orders. One with several products counts once in each.',
                sql: 'count(DISTINCT s.purchaseorderkey)',
                addsUp: false,
            },
            purchase_amount: {
                description: 'Price of the units ordered.',
                sql: 'round(sum(s.purchaseamount), 2)',
                addsUp: true,
            },
            units_ordered: {
                description: 'Units ordered.',
                sql: 'sum(s.orderquantity)',
                addsUp: true,
            },
            units_received: {
                description: 'Units that arrived.',
                sql: 'sum(s.receivedquantity)',
                addsUp: true,
            },
            units_rejected: {
                description: 'Units that arrived and failed inspection.',
                sql: 'sum(s.rejectedquantity)',
                addsUp: true,
            },
            rejection_rate: {
                description:
                    'Units rejected as a percentage of the units received.',
                sql: 'round(100 * sum(s.rejectedquantity) / nullif(sum(s.receivedquantity), 0), 2)',
                addsUp: false,
            },
            rejected_amount: {
                description: 'Price of the units rejected.',
                sql: 'round(sum(s.rejectedquantity * s.unitprice), 2)',
                addsUp: true,
            },
        },
        splits: {
            ...calendarSplits('s.orderdate'),
            ...fiscalSplits,
            ...productSplits,
            vendor: {
                description: 'Vendor. The number is vendorkey',
                id: 's.vendorkey',
                sql: 'v.vendorname',
                joins: ['vendor'],
            },
            preferred_vendor: {
                description:
                    'yes or no: whether the company prefers the vendor over others',
                sql: `CASE WHEN v.preferredvendorstatus THEN 'yes' ELSE 'no' END`,
                joins: ['vendor'],
            },
        },
    },
    stock: {
        description:
            'Products and parts in stock, in US dollars. The records only have the stock of the day the warehouse was loaded, so an earlier period has none, and nothing shows whether it grew. The last 12 complete months are the ones before the month of the last sale.',
        from: `(
    WITH sale AS (
        SELECT productkey, orderdate, orderquantity, totalproductcost FROM factinternetsales
        UNION ALL
        SELECT productkey, orderdate, orderquantity, totalproductcost FROM factresellersales
    ), counted AS (
        SELECT date, datekey, date_trunc('month', least(date, (SELECT max(orderdate) FROM sale))) AS sales_end
        FROM (SELECT DISTINCT date, datekey FROM factproductinventory) AS day
    ), sold AS (
        SELECT datekey, productkey, sum(orderquantity) AS units_sold, sum(totalproductcost) AS cost_of_sales
        FROM counted JOIN sale ON orderdate >= sales_end - interval '1 year' AND sales_end > orderdate
        GROUP BY 1, 2
    )
    SELECT counted.date, datekey, productkey, unitsinstock, stockvalue, coalesce(units_sold, 0) AS units_sold, coalesce(cost_of_sales, 0) AS cost_of_sales
    FROM counted
    CROSS JOIN dimproduct
    LEFT JOIN factproductinventory USING (datekey, productkey)
    LEFT JOIN sold USING (datekey, productkey)
) AS s`,
        date: 's.date',
        isBalance: true,
        joins: {
            date: 'dimdate AS d ON d.datekey = s.datekey',
            ...productJoins,
        },
        measures: {
            stock_units: {
                description: 'Units in stock.',
                sql: 'sum(s.unitsinstock)',
                addsUp: true,
            },
            stock_value: {
                description:
                    'Units in stock at their current standard cost. It leaves out the units of units_without_cost, so the real value is higher.',
                sql: 'round(sum(s.stockvalue), 2)',
                addsUp: true,
            },
            units_without_cost: {
                description:
                    'Units in stock of parts without a standard cost, whose value is unknown.',
                sql: 'coalesce(sum(s.unitsinstock) FILTER (WHERE s.stockvalue = 0), 0)',
                addsUp: true,
            },
            products_without_count: {
                description:
                    'Products without a stock record. Their stock is unknown, which is different from none.',
                sql: 'count(*) FILTER (WHERE s.unitsinstock IS NULL)',
                addsUp: true,
            },
            units_sold: {
                description:
                    'Units sold to customers in the last 12 complete months. Parts are used in production and not sold, and some products are both.',
                sql: 'sum(s.units_sold)',
                addsUp: true,
            },
            days_of_inventory: {
                description:
                    'Days of sales that the stock would cover: its value divided by the average daily cost of sales of the last 12 complete months. It is an estimate for the whole company, because the stock also has parts and unfinished products.',
                sql: 'round(365 * sum(s.stockvalue) / nullif(sum(s.cost_of_sales), 0), 1)',
                addsUp: false,
            },
        },
        splits: {
            ...calendarSplits('s.date'),
            ...fiscalSplits,
            ...productSplits,
            still_sold: {
                description:
                    'yes or no: whether customers can still buy it. Parts are never sold, and have yes',
                sql: `CASE WHEN p.enddate IS NULL THEN 'yes' ELSE 'no' END`,
                joins: ['product'],
            },
        },
    },
};
