-- What happened: employees, retailers, customers, orders, stock, purchases and
-- expenses from January 2023 to 30 April 2026, the last day on record. It
-- follows the demand of plan.sql, except for these events:
--
-- - Four of the eight sales representatives in the United Kingdom left in March
--   2025. Hiring was paused, and their retailers buy 28% less from July 2025.
-- - Oliver Grant, the seller with the highest sales, gives larger discounts
--   every year, above the company's limit of 10%.
-- - Sweden's largest retailer buys 9% less every quarter from October 2024.
-- - Barrier Cream ran out from 8 November to 9 December 2025, because its
--   supplier delivered late.
-- - 75,000 units of sun care were bought for 2025, several times what it sells.
-- - A hotel company placed one large order in November 2024.
-- - The United Kingdom's online store sells 12% more than planned from 2025.
-- - Retailers pay later every year.
-- - Research got a tax refund once, in November 2025.

CREATE TEMPORARY TABLE today AS SELECT '2026-04-30'::date AS day;

-- People

INSERT INTO people.employees (id, job_id, first_name, last_name, email, hired_on)
SELECT id, id, first_name, last_name, lower(first_name || '.' || last_name) || '@haldenskincare.example',
    '2016-02-01'::date + (planning.chance('hired' || id) * 2300)::integer
FROM people.jobs
CROSS JOIN LATERAL (SELECT
    CASE id WHEN 25 THEN 'Oliver' ELSE (ARRAY['Amelia', 'Noah', 'Priya', 'Theo', 'Ingrid', 'Marcus', 'Hannah', 'Samir', 'Elin', 'Jonas', 'Grace', 'Felix', 'Nadia', 'Lars', 'Chloe', 'Henrik', 'Maya', 'Daniel', 'Sofie'])[1 + id % 19] END AS first_name,
    CASE id WHEN 25 THEN 'Grant' ELSE (ARRAY['Whitfield', 'Okafor', 'Berg', 'Hughes', 'Lindqvist', 'Patel', 'Marsh', 'Solberg', 'Doyle', 'Ekström', 'Farrow', 'Haugen', 'Bennett', 'Nyström', 'Clarke', 'Dahl', 'Reyes'])[1 + id % 17] END AS last_name
) AS name;

UPDATE people.employees SET
    left_on = '2025-03-14'::date + (id - 29) * 5,
    leaving_reason = CASE id WHEN 32 THEN 'Moved to another city' ELSE 'Took a job with a competitor for higher pay' END
WHERE id BETWEEN 29 AND 32;
UPDATE people.jobs SET note = 'Empty since March 2025. The Chief Financial Officer paused hiring on 1 April 2025 until the sales organization is reviewed.'
WHERE id BETWEEN 29 AND 32;

-- Retailers. `weight` is their size, and `first_seller` who looked after them
-- until March 2025.

CREATE TEMPORARY TABLE retailer AS
SELECT row_number() OVER ()::integer AS id, *
FROM (VALUES
    ('Marlowe & Finch', 'Department store', 'London', 1, 25, 2.3),
    ('Pennycress Pharmacies', 'Pharmacy chain', 'Manchester', 1, 25, 2.2),
    ('The Glow Rooms', 'Beauty chain', 'London', 1, 25, 2.1),
    ('Ashdown Beauty', 'Beauty chain', 'Birmingham', 1, 25, 2.0),
    ('Kestrel Pharmacy', 'Pharmacy', 'Leeds', 1, 26, 1.1),
    ('Larkhill Apothecary', 'Pharmacy', 'Bristol', 1, 26, 1.0),
    ('Brightwater Spa', 'Spa', 'Bath', 1, 26, 0.9),
    ('Copper Lane Beauty', 'Beauty shop', 'Sheffield', 1, 27, 1.0),
    ('Fern & Fable', 'Beauty shop', 'Edinburgh', 1, 27, 1.1),
    ('Harbour Pharmacy', 'Pharmacy', 'Liverpool', 1, 27, 0.9),
    ('Millbrook Spa', 'Spa', 'York', 1, 28, 1.0),
    ('Rowan Street Beauty', 'Beauty shop', 'Glasgow', 1, 28, 1.0),
    ('Saltmarsh Apothecary', 'Pharmacy', 'Brighton', 1, 29, 0.9),
    ('Tamsin Reed', 'Beauty shop', 'Oxford', 1, 29, 0.8),
    ('Upton Pharmacy Group', 'Pharmacy chain', 'Nottingham', 1, 29, 1.1),
    ('Violet & Vine', 'Beauty shop', 'Cambridge', 1, 30, 0.8),
    ('Westgate Pharmacy', 'Pharmacy', 'Newcastle', 1, 30, 0.8),
    ('Yarrow Spa', 'Spa', 'Exeter', 1, 30, 0.7),
    ('Thistle Beauty', 'Beauty shop', 'Aberdeen', 1, 31, 0.9),
    ('Old Mill Apothecary', 'Pharmacy', 'Norwich', 1, 31, 0.8),
    ('Peartree Beauty', 'Beauty shop', 'Leicester', 1, 32, 0.9),
    ('Quayside Pharmacy', 'Pharmacy', 'Cardiff', 1, 32, 0.8),
    ('Nordlys Apotek', 'Pharmacy chain', 'Oslo', 2, 39, 1.8),
    ('Fjordhud', 'Beauty chain', 'Bergen', 2, 39, 1.5),
    ('Havblikk Spa', 'Spa', 'Stavanger', 2, 39, 0.8),
    ('Bjørka Apotek', 'Pharmacy', 'Trondheim', 2, 40, 1.0),
    ('Vinterro', 'Beauty shop', 'Tromsø', 2, 40, 1.0),
    ('Solsiden Hudpleie', 'Beauty shop', 'Oslo', 2, 40, 0.9),
    ('Granli Apotek', 'Pharmacy', 'Drammen', 2, 41, 0.8),
    ('Kystro Velvære', 'Spa', 'Ålesund', 2, 41, 0.7),
    ('Lyngen Skjønnhet', 'Beauty shop', 'Kristiansand', 2, 41, 0.8),
    ('Myrdal Apotek', 'Pharmacy', 'Bodø', 2, 41, 0.7),
    ('Lindgren & Berg', 'Pharmacy chain', 'Stockholm', 3, 48, 3.8),
    ('Skärgårdens Apotek', 'Pharmacy', 'Gothenburg', 3, 48, 1.0),
    ('Björkhaga Hudvård', 'Beauty shop', 'Malmö', 3, 48, 1.0),
    ('Norrsken Spa', 'Spa', 'Umeå', 3, 48, 0.8),
    ('Sjövik Apotek', 'Pharmacy', 'Uppsala', 3, 49, 1.1),
    ('Ekdungen Skönhet', 'Beauty shop', 'Linköping', 3, 49, 0.9),
    ('Tallmo Hudvård', 'Beauty shop', 'Örebro', 3, 49, 0.9),
    ('Vita Liljan', 'Beauty shop', 'Lund', 3, 49, 0.8),
    ('Fjellstua Hotels', 'Hotel company', 'Oslo', 2, 39, 0)
) AS listed (name, kind, city, market_id, first_seller, weight);

INSERT INTO sales.retailers
SELECT id, name, kind, city, market_id, CASE WHEN first_seller BETWEEN 29 AND 32 THEN 26 + id % 3 ELSE first_seller END, 30
FROM retailer;

-- Retail orders: one a month for each retailer, with most of the products

CREATE TEMPORARY TABLE retail_order AS
SELECT 'R' || retailer.id || '-' || month AS key, retailer.*, month,
    month + (planning.chance('day' || retailer.id || month) * 26)::integer AS ordered_on,
    weight / sum(weight) OVER (PARTITION BY market_id, month)
        * CASE WHEN first_seller BETWEEN 29 AND 32 AND month >= '2025-07-01' THEN 0.72 ELSE 1 END
        * CASE WHEN name = 'Lindgren & Berg' AND month >= '2024-10-01'
            THEN power(0.91, 1 + (extract(year FROM month) - 2024) * 4 + floor((extract(month FROM month) - 1) / 3) - 3) ELSE 1 END AS share
FROM retailer
CROSS JOIN (SELECT DISTINCT units.month FROM planning.units, today WHERE units.month < day) AS months
WHERE weight > 0;

CREATE TEMPORARY TABLE line AS
SELECT retail_order.key, 'retail' AS channel, retail_order.market_id, NULL::integer AS customer, retail_order.id AS retailer_id,
    CASE WHEN first_seller BETWEEN 29 AND 32 AND month >= '2025-04-01' THEN 26 + retail_order.id % 3 ELSE first_seller END AS employee_id,
    ordered_on, product_id,
    (round(demand * share / 0.92 * (0.85 + 0.3 * planning.chance('units' || key || product_id)) / 6) * 6)::integer AS units,
    CASE WHEN first_seller = 25
        THEN round((CASE extract(year FROM month) WHEN 2023 THEN 6 WHEN 2024 THEN 10 WHEN 2025 THEN 17 ELSE 19 END + 4 * planning.chance('discount' || key) - 2)::numeric)
        ELSE round((2 + 3 * planning.chance('discount' || key))::numeric)
    END AS discount_percent
FROM retail_order
JOIN planning.units USING (month, market_id)
WHERE units.channel = 'retail' AND planning.chance('buys' || key || product_id) < 0.92;

INSERT INTO line SELECT 'hotel', 'retail', 2, NULL, id, first_seller, '2024-11-12', 1, 14000, 5 FROM retailer WHERE name = 'Fjellstua Hotels';

-- Online orders: 2.3 units on average, in one to three lines

INSERT INTO line
SELECT key, 'online', market_id, (floor(power(planning.chance('customer' || key), 0.8)
        * CASE market_id WHEN 1 THEN 6000 WHEN 2 THEN 2300 ELSE 1500 END
        * (0.3 + 0.7 * (month - '2023-01-01'::date) / 1210.0)))::integer,
    NULL, NULL, ordered_on, product_id, sum(units)::integer,
    CASE WHEN extract(month FROM ordered_on) = 11 AND extract(day FROM ordered_on) >= 24 THEN 15 ELSE 0 END
FROM (
    SELECT month, market_id, 'O' || market_id || '-' || month || '-' || number AS key,
        month + floor(planning.chance('day' || market_id || month || number) * extract(day FROM month + interval '1 month - 1 day'))::integer AS ordered_on
    FROM (
        SELECT month, market_id, sum(demand) * CASE WHEN market_id = 1 AND month >= '2025-01-01' THEN 1.12 ELSE 1 END / 2.3 AS orders
        FROM planning.units, today WHERE channel = 'online' AND month < day GROUP BY month, market_id
    ) AS expected
    CROSS JOIN LATERAL generate_series(1, round(orders)::integer) AS number
) AS online_order
CROSS JOIN LATERAL (
    SELECT number, planning.chance('product' || key || number) AS pick, CASE WHEN planning.chance('units' || key || number) < 0.35 THEN 2 ELSE 1 END AS units
    FROM generate_series(1, 1 + floor(planning.chance('lines' || key) * 2.4)::integer) AS number
) AS item
JOIN (
    SELECT month, market_id, product_id,
        (sum(demand) OVER running - demand) / sum(demand) OVER whole AS from_share, sum(demand) OVER running / sum(demand) OVER whole AS to_share
    FROM planning.units WHERE channel = 'online'
    WINDOW running AS (PARTITION BY month, market_id ORDER BY product_id), whole AS (PARTITION BY month, market_id)
) AS shares USING (month, market_id)
WHERE pick >= from_share AND pick < to_share
GROUP BY key, market_id, month, ordered_on, product_id;

DELETE FROM line WHERE units = 0 OR (product_id = 4 AND ordered_on BETWEEN '2025-11-08' AND '2025-12-09');

-- Customers, named in the order of their first purchase

CREATE TEMPORARY TABLE customer AS
SELECT row_number() OVER (ORDER BY min(ordered_on), market_id, customer)::integer AS id, market_id, customer, min(ordered_on) AS registered_on
FROM line WHERE channel = 'online' GROUP BY market_id, customer;

INSERT INTO sales.customers
SELECT id, first_name || ' ' || last_name, lower(first_name || '.' || last_name) || id || '@mail.example', market_id, registered_on
FROM customer
CROSS JOIN LATERAL (SELECT
    (ARRAY['Emma', 'Olivia', 'Ida', 'Nora', 'Maja', 'Alice', 'Freya', 'Ella', 'Astri', 'Wilma', 'Oscar', 'Leo', 'Jakob', 'Hugo', 'Isla', 'Ruth', 'Saga', 'Tuva', 'Adam', 'Zara'])[1 + floor(planning.chance('first' || id) * 20)::integer] AS first_name,
    (ARRAY['Hansen', 'Smith', 'Larsen', 'Jones', 'Karlsson', 'Taylor', 'Olsen', 'Brown', 'Nilsson', 'Evans', 'Moen', 'Walker', 'Holm', 'Wright', 'Strand', 'Green', 'Lund', 'Hall', 'Vik', 'Wood'])[1 + floor(planning.chance('last' || id) * 20)::integer] AS last_name
) AS name;

-- Orders

CREATE TEMPORARY TABLE numbered AS
SELECT row_number() OVER (ORDER BY ordered_on, key)::integer AS id, * FROM (
    SELECT DISTINCT key, channel, market_id, customer, retailer_id, employee_id, ordered_on FROM line
) AS head;

INSERT INTO sales.orders
SELECT numbered.id, channel, numbered.market_id, customer.id, retailer_id, employee_id, currency, ordered_on,
    CASE WHEN shipped_on <= day THEN shipped_on END,
    CASE channel WHEN 'online' THEN ordered_on ELSE ordered_on + 30 END,
    CASE WHEN paid_on <= day THEN paid_on END
FROM numbered
CROSS JOIN today
JOIN sales.markets ON markets.id = numbered.market_id
LEFT JOIN customer ON customer.market_id = numbered.market_id AND customer.customer = numbered.customer AND channel = 'online'
CROSS JOIN LATERAL (SELECT
    ordered_on + 1 + floor(planning.chance('ship' || key) * 3)::integer AS shipped_on,
    CASE channel WHEN 'online' THEN ordered_on ELSE ordered_on + (planning.chance('pay' || key) * 16 - 8
        + CASE extract(year FROM ordered_on) WHEN 2023 THEN 32 WHEN 2024 THEN 36 WHEN 2025 THEN 40 + 1.8 * extract(month FROM ordered_on) ELSE 66 END)::integer END AS paid_on
) AS dates
ORDER BY numbered.id;

INSERT INTO sales.order_lines (id, order_id, product_id, units, unit_price, discount_percent)
SELECT row_number() OVER (ORDER BY numbered.id, line.product_id), numbered.id, line.product_id, units, price, discount_percent
FROM line
JOIN numbered USING (key)
CROSS JOIN LATERAL (
    SELECT CASE line.channel WHEN 'online' THEN online_price ELSE retailer_price END AS price
    FROM products.prices
    WHERE prices.product_id = line.product_id AND prices.market_id = line.market_id AND valid_from <= line.ordered_on
    ORDER BY valid_from DESC LIMIT 1
) AS price;

SELECT setval(pg_get_serial_sequence('sales.orders', 'id'), max(id)) FROM sales.orders \g /dev/null
SELECT setval(pg_get_serial_sequence('sales.order_lines', 'id'), max(id)) FROM sales.order_lines \g /dev/null

INSERT INTO sales.returns (order_line_id, returned_on, units, refund, reason)
SELECT order_lines.id, returned_on, units, net_amount,
    (ARRAY['Didn''t suit their skin', 'Arrived damaged', 'Ordered by mistake', 'Didn''t like the scent'])[1 + floor(power(planning.chance('why' || order_lines.id), 1.6) * 4)::integer]
FROM sales.order_lines
JOIN sales.orders ON orders.id = order_id
CROSS JOIN today
CROSS JOIN LATERAL (SELECT ordered_on + 6 + floor(planning.chance('back' || order_lines.id) * 15)::integer AS returned_on) AS date
WHERE channel = 'online' AND planning.chance('return' || order_lines.id) < 0.035 AND returned_on <= day
ORDER BY returned_on, order_lines.id;

-- Stock and purchases: each month the company receives what brings the stock to
-- 1.6 months of the next month's sales. Returned products are thrown away.

INSERT INTO purchasing.suppliers VALUES
    (1, 'Thornbury Labs', 'United Kingdom', 'Moisturizers'),
    (2, 'Severn Fill & Pack', 'United Kingdom', 'Barrier Cream'),
    (3, 'Nordan Kosmetikk', 'Norway', 'Cleansers'),
    (4, 'Laboratoires Vellac', 'France', 'Serums'),
    (5, 'Costa Solar', 'Spain', 'Sun care');

DO $$
DECLARE
    item record;
    period date;
    stock integer;
    sold integer;
    target integer;
    bought integer;
    arrival date;
BEGIN
    FOR item IN SELECT * FROM products.products ORDER BY id LOOP
        SELECT ceil(sum(demand) * 1.6 / 100) * 100 INTO stock FROM planning.units WHERE product_id = item.id AND month = '2023-01-01';
        INSERT INTO products.stock_counts VALUES ('2022-12-31', item.id, stock);

        FOR period IN SELECT generate_series('2023-01-01'::date, '2026-04-01', '1 month')::date LOOP
            SELECT coalesce(sum(units), 0) INTO sold FROM sales.order_lines JOIN sales.orders ON orders.id = order_id
            WHERE product_id = item.id AND date_trunc('month', ordered_on) = period;
            SELECT sum(demand) * 1.6 INTO target FROM planning.units WHERE product_id = item.id AND month = period + interval '1 month';

            IF item.id = 4 AND period = '2025-10-01' THEN
                SELECT sum(units) INTO target FROM sales.order_lines JOIN sales.orders ON orders.id = order_id
                WHERE product_id = 4 AND date_trunc('month', ordered_on) = '2025-11-01';
                bought := target + sold - stock;
            ELSIF item.id = 4 AND period = '2025-11-01' THEN
                bought := 0;
            ELSE
                bought := ceil(greatest(0, target + sold - stock) / 100.0) * 100;
            END IF;
            IF item.id IN (11, 12) AND period = '2025-03-01' THEN
                bought := CASE item.id WHEN 11 THEN 40000 ELSE 35000 END;
            END IF;

            IF bought > 0 THEN
                arrival := period + 1 + floor(planning.chance('arrival' || item.id || period) * 4)::integer;
                INSERT INTO purchasing.purchase_orders (supplier_id, product_id, ordered_on, expected_on, received_on, units, unit_cost_gbp, note)
                SELECT CASE WHEN item.id = 4 THEN 2 ELSE CASE item.category WHEN 'Moisturizers' THEN 1 WHEN 'Cleansers' THEN 3 WHEN 'Serums' THEN 4 ELSE 5 END END,
                    item.id, arrival - 48, arrival, arrival, bought, unit_cost_gbp,
                    CASE WHEN item.id IN (11, 12) AND period = '2025-03-01' THEN 'Large order for the goal of leading sun care in the Nordics by 2026' END
                FROM products.costs WHERE product_id = item.id AND valid_from <= arrival ORDER BY valid_from DESC LIMIT 1;
            END IF;
            stock := stock + bought - sold;
            INSERT INTO products.stock_counts VALUES ((period + interval '1 month - 1 day')::date, item.id, stock);
        END LOOP;
    END LOOP;
END;
$$;

UPDATE purchasing.purchase_orders SET ordered_on = '2025-09-22', expected_on = '2025-11-05', received_on = '2025-12-09',
    note = 'Delivered 34 days late: the supplier''s filling line broke down'
WHERE product_id = 4 AND received_on BETWEEN '2025-12-01' AND '2025-12-31';

-- Expenses. Pay is the job's pay of 2026, 3% less for each year before it.

CREATE FUNCTION planning.pay(of_2026 numeric, month date) RETURNS numeric LANGUAGE sql IMMUTABLE
RETURN of_2026 * 1.15 / power(1.03, 2026 - extract(year FROM month));

-- Planned sales in the market's currency, at the prices known when the budget
-- was made: Norway's cut of May 2025 is in the budget of 2026.
CREATE TABLE planning.sales_plan AS
SELECT month, market_id, channel, product_id, currency,
    round(demand * budget_factor)::integer AS units,
    round((round(demand * budget_factor) * price * (1 - discount))::numeric, 2) AS sales,
    round(round(demand * budget_factor)::numeric * unit_cost_gbp / planning.rate(currency, month), 2) AS cost
FROM planning.units
JOIN sales.markets ON markets.id = market_id
CROSS JOIN LATERAL (SELECT make_date(extract(year FROM month)::integer, 1, 1) AS made_on,
    CASE WHEN channel = 'online' THEN 0 WHEN market_id = 1 THEN 0.06 ELSE 0.035 END AS discount) AS assumption
CROSS JOIN LATERAL (
    SELECT CASE channel WHEN 'online' THEN online_price ELSE retailer_price END AS price FROM products.prices
    WHERE prices.product_id = units.product_id AND prices.market_id = units.market_id AND valid_from <= made_on ORDER BY valid_from DESC LIMIT 1
) AS price
CROSS JOIN LATERAL (
    SELECT unit_cost_gbp FROM products.costs WHERE costs.product_id = units.product_id AND valid_from <= made_on ORDER BY valid_from DESC LIMIT 1
) AS cost
WHERE month >= '2024-01-01';

CREATE TABLE planning.fixed_cost (market_id integer, department text, account text, description text, monthly numeric);
INSERT INTO planning.fixed_cost VALUES
    (1, 'Marketing', 'Marketing', 'Campaigns in shops and online', 21000),
    (2, 'Marketing', 'Marketing', 'Campaigns in shops and online', 140000),
    (3, 'Marketing', 'Marketing', 'Campaigns in shops and online', 95000),
    (4, 'Marketing', 'Marketing', 'Brand and online store', 9000),
    (4, 'Research', 'Research', 'Laboratory materials and product tests', 14000),
    (4, 'Management', 'Premises', 'Offices and warehouse in London', 16000),
    (2, 'Sales', 'Premises', 'Office in Oslo', 52000),
    (3, 'Sales', 'Premises', 'Office in Stockholm', 39000),
    (4, 'Management', 'Other expenses', 'Software, insurance and advisers', 13000),
    (1, 'Sales', 'Other expenses', 'Travel and trade fairs', 4500),
    (2, 'Sales', 'Other expenses', 'Travel and trade fairs', 28000),
    (3, 'Sales', 'Other expenses', 'Travel and trade fairs', 21000);

INSERT INTO finance.expenses (spent_on, market_id, department, account, description, amount, currency)
SELECT expense.* FROM (
    SELECT (month + interval '1 month - 1 day')::date AS spent_on, jobs.market_id, department, 'Wages and salaries' AS account,
        'Payroll with employer''s contributions, ' || count(*) || CASE count(*) WHEN 1 THEN ' person' ELSE ' people' END AS description,
        round(sum(planning.pay(monthly_pay, month)) * (0.995 + 0.01 * planning.chance('payroll' || month || department || jobs.market_id))::numeric, 2) AS amount, currency
    FROM (SELECT DISTINCT month FROM planning.units, today WHERE month < day) AS months
    JOIN people.employees ON hired_on < month AND (left_on IS NULL OR left_on >= month)
    JOIN people.jobs ON jobs.id = job_id
    JOIN sales.markets ON markets.id = jobs.market_id
    GROUP BY month, jobs.market_id, department, currency
    UNION ALL
    SELECT month + 14, market_id, department, account, description,
        round(monthly * (1 + 0.03 * (extract(year FROM month) - 2025)) * CASE account WHEN 'Premises' THEN 1 ELSE 0.94 + 0.12 * planning.chance('expense' || month || market_id || account)::numeric END, 2), currency
    FROM (SELECT DISTINCT month FROM planning.units, today WHERE month < day) AS months
    CROSS JOIN planning.fixed_cost
    JOIN sales.markets ON markets.id = market_id
    UNION ALL
    SELECT (date_trunc('month', ordered_on) + interval '1 month - 1 day')::date, orders.market_id, 'Operations', 'Delivery', 'Carriers, ' || channel || ' orders',
        round(sum(CASE channel WHEN 'retail' THEN 0.40 * units ELSE 1.70 * units END) / planning.rate(orders.currency, date_trunc('month', ordered_on)::date), 2), orders.currency
    FROM sales.orders JOIN sales.order_lines ON order_id = orders.id
    GROUP BY date_trunc('month', ordered_on), orders.market_id, channel, orders.currency
    UNION ALL
    VALUES ('2025-11-18'::date, 4, 'Research', 'Research', 'Tax refund for research done from 2022 to 2024, paid once', -240000.00, 'GBP')
) AS expense
ORDER BY spent_on, market_id, account;

-- The plan by account: the budgets of 2024, 2025 and 2026, and the forecast of
-- April 2026 for the rest of the year. The budget of 2026 fills the empty jobs
-- from January. The forecast expects the open months to go as budgeted, with 3%
-- more retail sales in the United Kingdom.
CREATE TABLE planning.finance_plan AS
WITH months AS (
    SELECT DISTINCT month FROM planning.units WHERE month >= '2024-01-01'
), budget AS (
    SELECT month, market_id, CASE channel WHEN 'retail' THEN '1111' ELSE '1112' END AS account, sum(sales) AS amount FROM planning.sales_plan GROUP BY 1, 2, 3
    UNION ALL
    SELECT month, market_id, '1113', round(sum(sales) * 0.035, 2) FROM planning.sales_plan WHERE channel = 'online' GROUP BY 1, 2
    UNION ALL
    SELECT month, market_id, '1120', sum(cost) FROM planning.sales_plan GROUP BY 1, 2
    UNION ALL
    SELECT month, market_id, '1250', round(sum(CASE channel WHEN 'retail' THEN 0.40 * units ELSE 1.70 * units END) / planning.rate(currency, month), 2)
    FROM planning.sales_plan GROUP BY month, market_id, currency
    UNION ALL
    SELECT month, market_id, '9100', sum(units) FROM planning.sales_plan GROUP BY 1, 2
    UNION ALL
    SELECT month, market_id, '1210', round(sum(planning.pay(monthly_pay, month)), 2) FROM months CROSS JOIN people.jobs GROUP BY 1, 2
    UNION ALL
    SELECT month, market_id, '9200', count(*) FROM months CROSS JOIN people.jobs GROUP BY 1, 2
    UNION ALL
    SELECT month, market_id, CASE account WHEN 'Marketing' THEN '1220' WHEN 'Research' THEN '1230' WHEN 'Premises' THEN '1240' ELSE '1260' END,
        round(sum(monthly) * (1 + 0.03 * (extract(year FROM month) - 2025)), 2)
    FROM months CROSS JOIN planning.fixed_cost GROUP BY month, market_id, account
)
SELECT 'Budget' AS scenario, * FROM budget
UNION ALL
SELECT 'Forecast', month, market_id, account,
    CASE WHEN market_id = 1 AND account IN ('1111', '1120', '1250', '9100') THEN round(amount * 1.03, 2) ELSE amount END
FROM budget, today WHERE month > day;
