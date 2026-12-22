-- Markets, products, prices, costs and jobs, and what the company planned to
-- sell: units for each month, market, channel and product from 2023 to 2026.
-- data.sql derives the real orders from the same expected demand.
--
-- `planning` is a temporary schema: the setup saves its two plans as files and
-- drops it.

CREATE SCHEMA planning;

-- A number from 0 up to 1 that depends only on the text, so every setup
-- creates the same company.
CREATE FUNCTION planning.chance(key text) RETURNS double precision LANGUAGE sql IMMUTABLE
RETURN (('x' || substr(md5(key), 1, 8))::bit(32)::bigint) / 4294967296.0;

INSERT INTO sales.markets VALUES
    (1, 'United Kingdom', 'GBP', true),
    (2, 'Norway', 'NOK', true),
    (3, 'Sweden', 'SEK', true),
    (4, 'Head office', 'GBP', false);

CREATE TABLE planning.product (
    id integer, name text, category text, size text, price_gbp numeric, cost_gbp numeric, retail_share numeric, online_share numeric
);
INSERT INTO planning.product VALUES
    (1, 'Daily Moisturizer', 'Moisturizers', '50 ml', 24, 4.70, 0.15, 0.13),
    (2, 'Night Cream', 'Moisturizers', '50 ml', 32, 6.40, 0.09, 0.09),
    (3, 'Rich Winter Cream', 'Moisturizers', '50 ml', 29, 5.80, 0.08, 0.07),
    (4, 'Barrier Cream', 'Moisturizers', '75 ml', 34, 6.60, 0.15, 0.17),
    (5, 'Gentle Cleanser', 'Cleansers', '150 ml', 16, 3.30, 0.12, 0.09),
    (6, 'Foam Cleanser', 'Cleansers', '150 ml', 15, 3.10, 0.09, 0.06),
    (7, 'Cleansing Balm', 'Cleansers', '100 ml', 22, 4.60, 0.06, 0.08),
    (8, 'Vitamin C Serum', 'Serums', '30 ml', 42, 8.90, 0.06, 0.09),
    (9, 'Hyaluronic Serum', 'Serums', '30 ml', 36, 7.10, 0.07, 0.08),
    (10, 'Retinal Night Serum', 'Serums', '30 ml', 48, 15.40, 0.04, 0.06),
    (11, 'Daily Sun Fluid SPF 50', 'Sun care', '50 ml', 26, 5.60, 0.05, 0.05),
    (12, 'Family Sun Lotion SPF 30', 'Sun care', '200 ml', 21, 5.10, 0.04, 0.03);

INSERT INTO products.products
SELECT id, name, category, size, CASE WHEN id = 10 THEN '2022-03-01' WHEN id > 10 THEN '2021-04-01' ELSE '2017-09-01' END::date
FROM planning.product;

-- Prices: the yearly list, 3% more in 2025, and Norway's cut in May 2025.
-- Retailers pay 55% of the online price.
CREATE TABLE planning.local_price AS
SELECT product.id AS product_id, market.id AS market_id, listed.valid_from, listed.reason,
    CASE market.currency
        WHEN 'GBP' THEN round(product.price_gbp * listed.factor, 1)
        WHEN 'NOK' THEN round(product.price_gbp * listed.factor * 13.6)
        ELSE round(product.price_gbp * listed.factor * 13.1)
    END AS price
FROM planning.product
CROSS JOIN sales.markets AS market
JOIN (VALUES
    (NULL, '2023-01-01'::date, 1.00, 'Yearly price list'),
    (NULL, '2025-01-01', 1.03, 'Yearly price list'),
    (2, '2025-05-01', 0.927, 'Cut by 10% to match the new prices of the competitor Fjellro')
) AS listed (market_id, valid_from, factor, reason) ON listed.market_id IS NULL OR listed.market_id = market.id
WHERE market.sells;

INSERT INTO products.prices (product_id, market_id, online_price, retailer_price, valid_from, reason)
SELECT product_id, market_id, price, round(price * 0.55, 2), valid_from, reason
FROM planning.local_price ORDER BY valid_from, market_id, product_id;

INSERT INTO products.costs (product_id, unit_cost_gbp, valid_from, reason)
SELECT id, cost_gbp, '2023-01-01'::date, 'Agreed with the manufacturer' FROM planning.product
UNION ALL
SELECT id, round(cost_gbp * 1.02, 2), '2025-01-01', 'Yearly agreement with the manufacturer' FROM planning.product WHERE id <> 10
UNION ALL
VALUES (10, 29.80, '2024-09-01'::date, 'The only supplier of encapsulated retinal doubled its price')
ORDER BY 3, 1;

INSERT INTO finance.exchange_rates
SELECT month::date, currency,
    round((base * (1 + 0.03 * sin(extract(epoch FROM month) / 86400 / 170 + shift)))::numeric, 6)
FROM generate_series('2023-01-01'::date, '2026-04-01', '1 month') AS month
CROSS JOIN (VALUES ('NOK', 0.0740, 0), ('SEK', 0.0765, 2)) AS currency (currency, base, shift);

-- The rate of a month, or the last known one for the months after it. Pounds are 1.
CREATE FUNCTION planning.rate(wanted_currency text, wanted_month date) RETURNS numeric LANGUAGE sql STABLE
RETURN CASE WHEN wanted_currency = 'GBP' THEN 1 ELSE (
    SELECT gbp_per_unit FROM finance.exchange_rates
    WHERE currency = wanted_currency AND month <= wanted_month ORDER BY month DESC LIMIT 1) END;

-- How much each category sells in each month, 1 being an average month.
CREATE TABLE planning.season AS
SELECT category, month_number, factor
FROM (VALUES
    ('Moisturizers', ARRAY[1.22, 1.14, 1.04, 0.92, 0.84, 0.78, 0.76, 0.80, 0.94, 1.08, 1.22, 1.26]),
    ('Cleansers', ARRAY[1.03, 1.00, 1.00, 0.98, 0.98, 0.97, 0.96, 0.98, 1.00, 1.02, 1.04, 1.04]),
    ('Serums', ARRAY[1.05, 1.03, 1.00, 0.96, 0.94, 0.92, 0.92, 0.95, 1.00, 1.04, 1.09, 1.10]),
    ('Sun care', ARRAY[0.25, 0.35, 0.60, 1.05, 1.75, 2.30, 2.40, 1.70, 0.75, 0.35, 0.25, 0.25])
) AS curve (category, factors)
CROSS JOIN LATERAL unnest(factors) WITH ORDINALITY AS month (factor, month_number);

-- Expected units of each product. `demand` is what customers want when nothing
-- unusual happens; `budget` is what the company planned. The United Kingdom's
-- budget is 3% too high every year.
CREATE TABLE planning.units AS
SELECT month::date AS month, market.id AS market_id, channel.name AS channel, product.id AS product_id,
    channel.monthly_units * season.factor * (1 + 0.06 * (extract(year FROM month) - 2023))
        * CASE channel.name WHEN 'retail' THEN product.retail_share ELSE product.online_share END AS demand,
    CASE WHEN market.id = 1 AND month >= '2024-01-01' THEN 1.03 ELSE 1 END
        * CASE WHEN market.id = 1 AND channel.name = 'online' AND month >= '2026-01-01' THEN 1.10 ELSE 1 END AS budget_factor
FROM generate_series('2023-01-01'::date, '2026-12-01', '1 month') AS month
CROSS JOIN sales.markets AS market
JOIN (VALUES (1, 'retail', 14600), (2, 'retail', 7000), (3, 'retail', 4700), (1, 'online', 2200), (2, 'online', 820), (3, 'online', 520))
    AS channel (market_id, name, monthly_units) ON channel.market_id = market.id
CROSS JOIN planning.product
JOIN planning.season ON season.category = product.category AND season.month_number = extract(month FROM month);

-- Jobs, with their pay for 2026. Pay rises 3% every January, and employer's
-- contributions add 15%.
INSERT INTO people.jobs (id, title, department, market_id, monthly_pay)
SELECT row_number() OVER (ORDER BY position, number), title, department, market_id, pay
FROM (VALUES
    (1, 'Chief Executive Officer', 'Management', 4, 1, 8200),
    (2, 'Chief Financial Officer', 'Finance', 4, 1, 6900),
    (3, 'Head of Sales', 'Sales', 4, 1, 6100),
    (4, 'Head of Operations', 'Operations', 4, 1, 5400),
    (5, 'Accountant', 'Finance', 4, 2, 3100),
    (6, 'People Manager', 'People', 4, 1, 3500),
    (7, 'Research Scientist', 'Research', 4, 4, 3700),
    (8, 'Buyer', 'Operations', 4, 1, 3000),
    (9, 'Warehouse Worker', 'Operations', 4, 7, 2250),
    (10, 'Marketing Specialist', 'Marketing', 4, 3, 2900),
    (11, 'Online Store Manager', 'Marketing', 4, 1, 3600),
    (12, 'Sales Manager', 'Sales', 1, 1, 4300),
    (13, 'Sales Representative', 'Sales', 1, 8, 3000),
    (14, 'Customer Service Agent', 'Customer service', 1, 5, 2150),
    (15, 'Country Manager', 'Sales', 2, 1, 68000),
    (16, 'Sales Representative', 'Sales', 2, 3, 47000),
    (17, 'Customer Service Agent', 'Customer service', 2, 4, 38000),
    (18, 'Marketing Specialist', 'Marketing', 2, 1, 45000),
    (19, 'Country Manager', 'Sales', 3, 1, 56000),
    (20, 'Sales Representative', 'Sales', 3, 2, 38000),
    (21, 'Customer Service Agent', 'Customer service', 3, 3, 31000),
    (22, 'Marketing Specialist', 'Marketing', 3, 1, 37000)
) AS job (position, title, department, market_id, people, pay)
CROSS JOIN LATERAL generate_series(1, people) AS number;
