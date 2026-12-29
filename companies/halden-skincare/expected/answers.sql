-- What a report on Halden Skincare has to find, in pounds, calculated from the
-- warehouse and the operational database with separate queries. Run each part in
-- the database its heading names.

\c haldendw
\echo Budget 2025: each line against its budget, by market
WITH pounds AS (
    SELECT dim_market.name AS market, scenario, account_key, dim_account.name AS line,
        amount * coalesce(gbp_per_unit, 1) * CASE WHEN account_key IN ('1111', '1112') THEN 1 ELSE -1 END AS effect
    FROM fact_finance
    JOIN dim_market USING (market_key)
    JOIN dim_account USING (account_key)
    LEFT JOIN fact_exchange_rate AS rate ON rate.month = fact_finance.month AND rate.currency = fact_finance.currency
    WHERE fact_finance.month BETWEEN '2025-01-01' AND '2025-12-01' AND measure = 'money'
)
SELECT coalesce(market, 'All') AS market, coalesce(line, 'Result before tax') AS line,
    round(sum(effect) FILTER (WHERE scenario = 'Actual')) AS actual, round(sum(effect) FILTER (WHERE scenario = 'Budget')) AS budget,
    round(sum(effect * CASE scenario WHEN 'Actual' THEN 1 ELSE -1 END)) AS effect_on_result
FROM pounds GROUP BY GROUPING SETS ((market, line), (market), (line), ()) ORDER BY 1, 2;

\echo Cost of the price cut in Norway, May to December 2025: 10% of the old price on the units sold
SELECT round(sum(sales_gbp / 0.9 * 0.1)) AS lost FROM fact_sales WHERE market_key = 2 AND date BETWEEN '2025-05-01' AND '2025-12-31';

\echo Refunds by year of the return: the sales and the finance records agree, but for a penny of rounding
SELECT year, sales_records, finance_records
FROM (SELECT extract(year FROM returned_on) AS year, round(sum(refund_gbp), 2) AS sales_records FROM fact_sales WHERE returned_on IS NOT NULL GROUP BY 1) AS sales
JOIN (
    SELECT extract(year FROM fact_finance.month) AS year, round(sum(amount * coalesce(gbp_per_unit, 1)), 2) AS finance_records
    FROM fact_finance LEFT JOIN fact_exchange_rate AS rate ON rate.month = fact_finance.month AND rate.currency = fact_finance.currency
    WHERE account_key = '1113' AND scenario = 'Actual' GROUP BY 1
) AS finance USING (year) ORDER BY 1;

\echo Retail margin of each product in 2025, lowest first
SELECT dim_product.name, sum(units) AS units, round(sum(sales_gbp)) AS sales, round(sum(sales_gbp - cost_gbp)) AS margin, round(100 * sum(sales_gbp - cost_gbp) / sum(sales_gbp), 1) AS percent
FROM fact_sales JOIN dim_product USING (product_key) WHERE channel = 'retail' AND extract(year FROM date) = 2025 GROUP BY 1 ORDER BY 5 LIMIT 3;

\echo Sales, discount and margin of each seller in the United Kingdom, by year
SELECT dim_employee.name, extract(year FROM date) AS year, round(sum(sales_gbp)) AS sales, round(100 * sum(discount_amount) / sum(list_amount), 1) AS discount, round(sum(sales_gbp - cost_gbp)) AS margin
FROM fact_sales JOIN dim_employee USING (employee_key) WHERE fact_sales.market_key = 1 GROUP BY 1, 2 ORDER BY 2, 3 DESC;

\echo Sales of the largest Swedish retailer, against the other Swedish retailers, by quarter
SELECT date_trunc('quarter', date)::date AS quarter, round(sum(sales_gbp) FILTER (WHERE name = 'Lindgren & Berg')) AS lindgren_berg, round(sum(sales_gbp) FILTER (WHERE name <> 'Lindgren & Berg')) AS others
FROM fact_sales JOIN dim_customer USING (customer_key) WHERE dim_customer.market_key = 3 AND channel = 'retail' GROUP BY 1 ORDER BY 1;

\echo Retailers that lost their seller in March 2025, against the other retailers in the United Kingdom, by half year
SELECT extract(year FROM date) AS year, CASE WHEN extract(month FROM date) < 7 THEN 1 ELSE 2 END AS half,
    sum(units) FILTER (WHERE lost) AS lost_their_seller, sum(units) FILTER (WHERE NOT lost) AS others
FROM fact_sales JOIN (
    SELECT customer_key, bool_or(left_on IS NOT NULL) AS lost FROM fact_sales JOIN dim_employee USING (employee_key) GROUP BY 1
) AS retailer USING (customer_key)
WHERE market_key = 1 GROUP BY 1, 2 ORDER BY 1, 2;

\echo Stock on 30 April 2026, in months of the last twelve months of sales
SELECT name, stock.units, round(value_gbp) AS value, round(stock.units / (sold.units / 12.0), 1) AS months
FROM fact_stock AS stock JOIN dim_product USING (product_key)
JOIN (SELECT product_key, sum(units_sold) AS units FROM fact_stock WHERE counted_on > '2025-04-30' GROUP BY 1) AS sold USING (product_key)
WHERE counted_on = '2026-04-30' ORDER BY 4 DESC;

\echo The one order that will not repeat
SELECT date, dim_customer.name, units, round(sales_gbp) AS sales, round(sales_gbp - cost_gbp) AS margin FROM fact_sales JOIN dim_customer USING (customer_key) ORDER BY units DESC LIMIT 1;

\echo Online sales in the United Kingdom against the budget
SELECT extract(year FROM month) AS year, round(sum(amount) FILTER (WHERE scenario = 'Actual')) AS actual, round(sum(amount) FILTER (WHERE scenario = 'Budget')) AS budget
FROM fact_finance WHERE market_key = 1 AND account_key = '1112' AND month BETWEEN '2024-01-01' AND '2026-04-01' GROUP BY 1 ORDER BY 1;

\echo Stock at the end of each year and on 30 April 2026
SELECT counted_on, sum(units) AS units, round(sum(value_gbp)) AS value FROM fact_stock WHERE counted_on IN ('2023-12-31', '2024-12-31', '2025-12-31', '2026-04-30') GROUP BY 1 ORDER BY 1;

\echo Products above the goal of three months of stock, and the value beyond it
SELECT counted_on, name, units, round(months, 1) AS months, round(value_gbp * (1 - 3 / months)) AS value_beyond
FROM (
    SELECT stock.counted_on, stock.product_key, stock.units, stock.value_gbp, stock.units / (sum(sold.units_sold) / 12.0) AS months
    FROM fact_stock AS stock JOIN fact_stock AS sold ON sold.product_key = stock.product_key AND sold.counted_on > stock.counted_on - interval '1 year' AND sold.counted_on <= stock.counted_on
    WHERE stock.counted_on IN ('2024-12-31', '2025-12-31', '2026-04-30') GROUP BY 1, 2, 3, 4
) AS stock JOIN dim_product USING (product_key) WHERE months > 3 ORDER BY 1, 4 DESC;

\echo Purchases by year of arrival, and those that arrived late
SELECT extract(year FROM expected_on) AS year, count(*) AS orders, count(*) FILTER (WHERE received_on > expected_on) AS late, sum(units) AS units, round(sum(cost_gbp)) AS cost FROM fact_purchase GROUP BY 1 ORDER BY 1;
SELECT dim_product.name AS product, dim_supplier.name AS supplier, ordered_on, expected_on, received_on, received_on - expected_on AS days_late, units, note
FROM fact_purchase JOIN dim_product USING (product_key) JOIN dim_supplier USING (supplier_key) WHERE received_on > expected_on OR units >= 30000 ORDER BY ordered_on;

\echo Barrier Cream around the late delivery, and the units its movements do not explain
SELECT counted_on, units, units_received, units_sold, units - lag(units) OVER (ORDER BY counted_on) - units_received + units_sold AS unexplained
FROM fact_stock WHERE product_key = 4 AND counted_on BETWEEN '2025-08-31' AND '2026-01-31' ORDER BY 1;

\echo Dates of the records of purchases, stock and orders
SELECT (SELECT max(ordered_on) FROM fact_purchase) AS last_purchase, (SELECT count(*) FROM fact_purchase WHERE received_on IS NULL) AS not_received, (SELECT max(counted_on) FROM fact_stock) AS last_count, (SELECT max(date) FROM fact_sales) AS last_sale;

\c halden
\echo Days retailers take to pay, by quarter of the order, and what they owe on 30 April 2026
SELECT date_trunc('quarter', ordered_on)::date AS quarter, round(avg(paid_on - ordered_on)) AS days FROM sales.orders WHERE channel = 'retail' AND ordered_on < '2026-01-01' GROUP BY 1 ORDER BY 1;
SELECT round(sum(net_amount * coalesce(gbp_per_unit, 1))) AS owed, round(sum(net_amount * coalesce(gbp_per_unit, 1)) FILTER (WHERE payment_due_on < '2026-04-30')) AS overdue
FROM sales.orders JOIN sales.order_lines ON order_id = orders.id
LEFT JOIN finance.exchange_rates ON exchange_rates.currency = orders.currency AND month = date_trunc('month', ordered_on)
WHERE paid_on IS NULL;

\echo Days without a sale of Barrier Cream, and its late delivery
SELECT previous + 1 AS from_day, ordered_on - 1 AS to_day FROM (SELECT ordered_on, lag(ordered_on) OVER (ORDER BY ordered_on) AS previous FROM sales.orders JOIN sales.order_lines ON order_id = orders.id WHERE product_id = 4) AS sale WHERE ordered_on - previous > 5;
SELECT expected_on, received_on, note FROM purchasing.purchase_orders WHERE received_on > expected_on;
