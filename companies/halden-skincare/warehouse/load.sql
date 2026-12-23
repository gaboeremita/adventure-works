-- Fills the warehouse from the operational database, read through postgres_fdw,
-- and from the budget and forecast files the setup saves in /warehouse-data.
--
-- The load-warehouse command creates the foreign server named operational
-- before it runs this file.
--
-- Actual finance figures are totals of the orders, returns, costs and expenses,
-- so finance and sales always agree. Costs are in pounds, and are converted to
-- each market's currency with the rate of the month.

CREATE SCHEMA source;
IMPORT FOREIGN SCHEMA sales FROM SERVER operational INTO source;
IMPORT FOREIGN SCHEMA products FROM SERVER operational INTO source;
IMPORT FOREIGN SCHEMA purchasing FROM SERVER operational INTO source;
IMPORT FOREIGN SCHEMA people FROM SERVER operational INTO source;
IMPORT FOREIGN SCHEMA finance FROM SERVER operational INTO source;

INSERT INTO dim_date
SELECT date::date, to_char(date, 'FMDay'), date_trunc('month', date)::date, to_char(date, 'FMMonth'),
    extract(month FROM date), extract(quarter FROM date), extract(year FROM date)
FROM generate_series('2023-01-01'::date, '2026-12-31', '1 day') AS date;

INSERT INTO dim_market SELECT id, name, currency, sells FROM source.markets;
INSERT INTO dim_product SELECT id, name, category, size, launched_on FROM source.products;

INSERT INTO dim_customer
SELECT 'C' || id, 'online', name, NULL, market_id, registered_on FROM source.customers
UNION ALL
SELECT 'R' || retailers.id, 'retailer', name, city, retailers.market_id, min(ordered_on)
FROM source.retailers LEFT JOIN source.orders ON retailer_id = retailers.id
GROUP BY retailers.id, name, city, retailers.market_id;

INSERT INTO dim_employee
SELECT employees.id, first_name || ' ' || last_name, title, department, market_id, hired_on, left_on
FROM source.employees JOIN source.jobs ON jobs.id = job_id;

INSERT INTO dim_account VALUES
    ('1000', NULL, 'Result before tax', 1, 'money'),
    ('1100', '1000', 'Gross profit', 1, 'money'),
    ('1110', '1100', 'Net sales', 1, 'money'),
    ('1111', '1110', 'Sales to retailers', 1, 'money'),
    ('1112', '1110', 'Online sales', 1, 'money'),
    ('1113', '1110', 'Returns', -1, 'money'),
    ('1120', '1100', 'Cost of goods sold', -1, 'money'),
    ('1200', '1000', 'Operating expenses', -1, 'money'),
    ('1210', '1200', 'Wages and salaries', 1, 'money'),
    ('1220', '1200', 'Marketing', 1, 'money'),
    ('1230', '1200', 'Research', 1, 'money'),
    ('1240', '1200', 'Premises', 1, 'money'),
    ('1250', '1200', 'Delivery', 1, 'money'),
    ('1260', '1200', 'Other expenses', 1, 'money'),
    ('9100', NULL, 'Units sold', 0, 'units'),
    ('9200', NULL, 'Employees', 0, 'headcount');

INSERT INTO fact_exchange_rate SELECT month, currency, gbp_per_unit FROM source.exchange_rates;

CREATE TEMPORARY TABLE cost_period AS
SELECT product_id, unit_cost_gbp, valid_from, lead(valid_from, 1, 'infinity') OVER (PARTITION BY product_id ORDER BY valid_from) AS valid_to
FROM source.costs;

INSERT INTO fact_sales
SELECT line.id, order_id, ordered_on, market_id, channel, line.product_id, coalesce('R' || retailer_id, 'C' || customer_id), employee_id,
    line.units, orders.currency, line.units * unit_price, line.units * unit_price - net_amount, net_amount,
    net_amount * coalesce(rate.gbp_per_unit, 1), line.units * unit_cost_gbp, returned_on, coalesce(refund, 0) * coalesce(return_rate.gbp_per_unit, 1)
FROM source.order_lines AS line
JOIN source.orders ON orders.id = order_id
JOIN cost_period ON cost_period.product_id = line.product_id AND ordered_on >= valid_from AND ordered_on < valid_to
LEFT JOIN fact_exchange_rate AS rate ON rate.currency = orders.currency AND rate.month = date_trunc('month', ordered_on)
LEFT JOIN source.returns ON order_line_id = line.id
LEFT JOIN fact_exchange_rate AS return_rate ON return_rate.currency = orders.currency AND return_rate.month = date_trunc('month', returned_on);

COPY fact_sales_budget (month, market_key, channel, product_key, currency, units, sales_amount, cost_amount)
FROM '/warehouse-data/sales_plan.csv' CSV HEADER;

CREATE TEMPORARY TABLE finance_plan (scenario text, month date, market_id integer, account text, amount numeric);
COPY finance_plan FROM '/warehouse-data/finance_plan.csv' CSV HEADER;

CREATE TEMPORARY TABLE actual AS
WITH amount AS (
    SELECT date_trunc('month', date)::date AS month, market_key, CASE channel WHEN 'retail' THEN '1111' ELSE '1112' END AS account_key, sum(sales_amount) AS amount
    FROM fact_sales GROUP BY 1, 2, 3
    UNION ALL
    SELECT date_trunc('month', returned_on)::date, market_id, '1113', sum(refund)
    FROM source.returns JOIN source.order_lines ON order_lines.id = order_line_id JOIN source.orders ON orders.id = order_id GROUP BY 1, 2
    UNION ALL
    SELECT date_trunc('month', date)::date, market_key, '1120', round(sum(cost_gbp / coalesce(gbp_per_unit, 1)), 2)
    FROM fact_sales LEFT JOIN fact_exchange_rate AS rate ON rate.currency = fact_sales.currency AND rate.month = date_trunc('month', date) GROUP BY 1, 2
    UNION ALL
    SELECT date_trunc('month', spent_on)::date, market_id, account_key, sum(amount)
    FROM source.expenses JOIN dim_account ON dim_account.name = account GROUP BY 1, 2, 3
    UNION ALL
    SELECT date_trunc('month', date)::date, market_key, '9100', sum(units) FROM fact_sales GROUP BY 1, 2
    UNION ALL
    SELECT month, market_id, '9200', count(*)
    FROM fact_exchange_rate JOIN source.employees ON currency = 'NOK' AND hired_on < month AND (left_on IS NULL OR left_on >= month)
    JOIN source.jobs ON jobs.id = job_id GROUP BY 1, 2
)
SELECT * FROM amount;

INSERT INTO fact_finance
SELECT month, market_key, account_key, scenario, currency, amount
FROM (
    SELECT month, market_key, account_key, 'Actual' AS scenario, amount FROM actual
    UNION ALL
    SELECT month, market_id, account, scenario, amount FROM finance_plan
    UNION ALL
    SELECT month, market_key, account_key, 'Forecast', amount FROM actual WHERE month >= '2026-01-01'
) AS entry
JOIN dim_market USING (market_key);

INSERT INTO fact_stock
SELECT counted_on, count.product_id, count.units, count.units * unit_cost_gbp, coalesce(received.units, 0), coalesce(sold.units, 0)
FROM source.stock_counts AS count
JOIN cost_period ON cost_period.product_id = count.product_id AND greatest(counted_on, '2023-01-01') >= valid_from AND greatest(counted_on, '2023-01-01') < valid_to
LEFT JOIN (SELECT product_id, date_trunc('month', received_on) AS month, sum(units) AS units FROM source.purchase_orders GROUP BY 1, 2) AS received
    ON received.product_id = count.product_id AND received.month = date_trunc('month', counted_on)
LEFT JOIN (SELECT product_key, date_trunc('month', date) AS month, sum(units) AS units FROM fact_sales GROUP BY 1, 2) AS sold
    ON sold.product_key = count.product_id AND sold.month = date_trunc('month', counted_on);

INSERT INTO dim_supplier SELECT id, name, country, makes FROM source.suppliers;

INSERT INTO fact_purchase
SELECT id, supplier_id, product_id, ordered_on, expected_on, received_on, units, units * unit_cost_gbp, note
FROM source.purchase_orders;

DROP SCHEMA source CASCADE;
ANALYZE;
