-- Moves every date in the operational AdventureWorks database forward by the
-- same number of days, so the company's latest activity falls within the
-- week before yesterday. The shift is a whole number of weeks, which keeps
-- every date on its original day of the week.
--
-- Activity means orders placed and shipped (sales and purchasing), stock
-- movements and work orders. Shifted: every date and timestamp column, and
-- ISO dates (YYYY-MM-DD) inside XML columns, such as a customer's first
-- purchase date in their survey.
--
-- Purchase order 4002 is removed first: it is dated seven weeks after any
-- other activity and would otherwise set the anchor on its own.
--
-- After the shift, "last modified" timestamps and vendors' last receipt dates
-- that still fall after yesterday are set to yesterday, since no record can
-- change after the present. Planned dates, such as due dates and special
-- offer end dates, can stay in the future.
--
-- Then the parts Microsoft left on older timelines are brought in line with
-- the orders: reseller orders, employee dates, customer surveys, work order
-- end dates, product sell end dates, list price and cost periods, credit card
-- expiry dates, job candidates, product reviews, vendors' last receipt dates,
-- purchase order statuses and stock movements, exchange rates, the stored
-- year-to-date totals, salespeople's territories and quotas, and stores'
-- salespeople. Special offers that gave no discount are replaced, every order
-- outside the United States records its country's currency, vendors still
-- ordered from are active, and only employees keep company email addresses.
--
-- The schemas pe, hr, pr, pu and sa are removed: they only hold views that
-- repeat the person, humanresources, production, purchasing and sales tables
-- under shorter names.
--
-- Last, every sequence that numbers new rows continues after the highest id
-- in its table, since the rows were loaded with their ids.

DROP SCHEMA pe, hr, pr, pu, sa CASCADE;

DELETE FROM purchasing.purchaseorderdetail WHERE purchaseorderid = 4002;
DELETE FROM purchasing.purchaseorderheader WHERE purchaseorderid = 4002;

CREATE FUNCTION pg_temp.shift_iso_dates(content text, shift_days integer)
RETURNS text
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
    shifted text := '';
    remaining text := content;
    found_date text;
    found_at integer;
BEGIN
    LOOP
        found_date := (regexp_match(remaining, '(?<![0-9-])[0-9]{4}-[0-9]{2}-[0-9]{2}(?![0-9-])'))[1];
        EXIT WHEN found_date IS NULL;

        found_at := position(found_date IN remaining);
        shifted := shifted
            || left(remaining, found_at - 1)
            || to_char(found_date::date + shift_days, 'YYYY-MM-DD');
        remaining := substr(remaining, found_at + length(found_date));
    END LOOP;

    RETURN shifted || remaining;
END;
$$;

DO $$
DECLARE
    yesterday date := current_date - 1;
    latest_activity date;
    shift_days integer;
    target record;
BEGIN
    SELECT greatest(
        (SELECT max(orderdate) FROM sales.salesorderheader),
        (SELECT max(shipdate) FROM sales.salesorderheader),
        (SELECT max(orderdate) FROM purchasing.purchaseorderheader),
        (SELECT max(shipdate) FROM purchasing.purchaseorderheader),
        (SELECT max(transactiondate) FROM production.transactionhistory),
        (SELECT max(startdate) FROM production.workorder),
        (SELECT max(enddate) FROM production.workorder),
        (SELECT max(actualstartdate) FROM production.workorderrouting),
        (SELECT max(actualenddate) FROM production.workorderrouting)
    )::date
    INTO latest_activity;

    shift_days := floor((yesterday - latest_activity) / 7.0)::integer * 7;

    RAISE NOTICE 'Shifting every date forward by % days', shift_days;

    FOR target IN
        SELECT
            columns.table_schema,
            columns.table_name,
            string_agg(
                CASE columns.data_type
                    WHEN 'xml' THEN format(
                        '%1$I = pg_temp.shift_iso_dates(%1$I::text, %2$s)::xml',
                        columns.column_name,
                        shift_days
                    )
                    WHEN 'date' THEN format('%1$I = %1$I + %2$s', columns.column_name, shift_days)
                    ELSE format('%1$I = %1$I + make_interval(days => %2$s)', columns.column_name, shift_days)
                END,
                ', '
            ) AS assignments
        FROM information_schema.columns
        JOIN information_schema.tables USING (table_schema, table_name)
        WHERE tables.table_type = 'BASE TABLE'
            AND columns.table_schema IN ('person', 'humanresources', 'production', 'purchasing', 'sales')
            AND columns.data_type IN ('date', 'timestamp without time zone', 'timestamp with time zone', 'xml')
        GROUP BY columns.table_schema, columns.table_name
    LOOP
        EXECUTE format('UPDATE %I.%I SET %s', target.table_schema, target.table_name, target.assignments);
    END LOOP;

    FOR target IN
        SELECT columns.table_schema, columns.table_name, columns.column_name
        FROM information_schema.columns
        JOIN information_schema.tables USING (table_schema, table_name)
        WHERE tables.table_type = 'BASE TABLE'
            AND columns.table_schema IN ('person', 'humanresources', 'production', 'purchasing', 'sales')
            AND (
                columns.column_name = 'modifieddate'
                OR (columns.table_schema = 'purchasing' AND columns.table_name = 'productvendor' AND columns.column_name = 'lastreceiptdate')
            )
    LOOP
        EXECUTE format(
            'UPDATE %1$I.%2$I SET %3$I = %4$L WHERE %3$I > %4$L',
            target.table_schema,
            target.table_name,
            target.column_name,
            yesterday
        );
    END LOOP;
END;
$$;

-- Some online order lines carry a special offer they got no discount from,
-- such as a volume discount on a single item. They carry No Discount instead.
UPDATE sales.salesorderdetail AS detail
SET specialofferid = 1
FROM sales.specialoffer AS offer
WHERE offer.specialofferid = detail.specialofferid
    AND detail.unitpricediscount <> offer.discountpct
    AND detail.unitpricediscount = 0;

-- Reseller orders end about two months before online orders in Microsoft's
-- data. They move forward by whole weeks, with their order lines' last
-- modified dates, their stock movements, and the salespeople's territory
-- assignments and quotas, so both channels end in the same week. Stock
-- movements that move past the archive's last date go to the current stock
-- history. Special offers used only by resellers move with them; offers used
-- by both channels are widened to cover every order that used them.
DO $$
DECLARE
    reseller_shift integer;
    archive_cutoff timestamp;
BEGIN
    SELECT floor((
        (SELECT max(orderdate) FROM sales.salesorderheader WHERE onlineorderflag)::date
        - (SELECT max(orderdate) FROM sales.salesorderheader WHERE NOT onlineorderflag)::date
    ) / 7.0)::integer * 7 INTO reseller_shift;

    RAISE NOTICE 'Moving reseller orders forward by % days', reseller_shift;

    UPDATE sales.salesorderheader
    SET orderdate = orderdate + make_interval(days => reseller_shift),
        duedate = duedate + make_interval(days => reseller_shift),
        shipdate = shipdate + make_interval(days => reseller_shift),
        modifieddate = least(modifieddate + make_interval(days => reseller_shift), current_date - 1)
    WHERE NOT onlineorderflag;

    UPDATE sales.salesorderdetail AS detail
    SET modifieddate = least(detail.modifieddate + make_interval(days => reseller_shift), current_date - 1)
    FROM sales.salesorderheader AS header
    WHERE header.salesorderid = detail.salesorderid AND NOT header.onlineorderflag;

    SELECT min(transactiondate) INTO archive_cutoff FROM production.transactionhistory;

    UPDATE production.transactionhistory AS movement
    SET transactiondate = movement.transactiondate + make_interval(days => reseller_shift),
        modifieddate = least(movement.modifieddate + make_interval(days => reseller_shift), current_date - 1)
    FROM sales.salesorderheader AS header
    WHERE movement.transactiontype = 'S'
        AND header.salesorderid = movement.referenceorderid
        AND NOT header.onlineorderflag;

    UPDATE production.transactionhistoryarchive AS movement
    SET transactiondate = movement.transactiondate + make_interval(days => reseller_shift),
        modifieddate = least(movement.modifieddate + make_interval(days => reseller_shift), current_date - 1)
    FROM sales.salesorderheader AS header
    WHERE movement.transactiontype = 'S'
        AND header.salesorderid = movement.referenceorderid
        AND NOT header.onlineorderflag;

    INSERT INTO production.transactionhistory
    SELECT * FROM production.transactionhistoryarchive WHERE transactiondate >= archive_cutoff;

    DELETE FROM production.transactionhistoryarchive WHERE transactiondate >= archive_cutoff;

    UPDATE sales.salesterritoryhistory
    SET startdate = startdate + make_interval(days => reseller_shift),
        enddate = enddate + make_interval(days => reseller_shift);

    UPDATE sales.salespersonquotahistory
    SET quotadate = quotadate + make_interval(days => reseller_shift);

    UPDATE sales.specialoffer AS offer
    SET startdate = startdate + make_interval(days => reseller_shift),
        enddate = enddate + make_interval(days => reseller_shift)
    WHERE EXISTS (
            SELECT FROM sales.salesorderdetail AS detail
            JOIN sales.salesorderheader AS header USING (salesorderid)
            WHERE detail.specialofferid = offer.specialofferid AND NOT header.onlineorderflag
        )
        AND NOT EXISTS (
            SELECT FROM sales.salesorderdetail AS detail
            JOIN sales.salesorderheader AS header USING (salesorderid)
            WHERE detail.specialofferid = offer.specialofferid AND header.onlineorderflag
        );

    UPDATE sales.specialoffer AS offer
    SET startdate = least(offer.startdate, used.first_use),
        enddate = greatest(offer.enddate, used.last_use)
    FROM (
        SELECT detail.specialofferid, min(header.orderdate) AS first_use, max(header.orderdate) AS last_use
        FROM sales.salesorderdetail AS detail
        JOIN sales.salesorderheader AS header USING (salesorderid)
        GROUP BY detail.specialofferid
    ) AS used
    WHERE used.specialofferid = offer.specialofferid;
END;
$$;

-- Employee dates are on an older timeline than the orders: nobody would have
-- been hired in the last twelve years. They move forward by whole weeks, as
-- far as possible while every salesperson is still hired before their first
-- sale and no employee record lands after yesterday.
DO $$
DECLARE
    employee_shift integer;
BEGIN
    SELECT floor(least(
        (
            SELECT min(first_sale.orderdate::date - employee.hiredate)
            FROM humanresources.employee AS employee
            JOIN (
                SELECT salespersonid, min(orderdate) AS orderdate
                FROM sales.salesorderheader
                GROUP BY salespersonid
            ) AS first_sale ON first_sale.salespersonid = employee.businessentityid
        ),
        current_date - 1 - greatest(
            (SELECT max(hiredate) FROM humanresources.employee),
            (SELECT max(startdate) FROM humanresources.employeedepartmenthistory),
            (SELECT max(enddate) FROM humanresources.employeedepartmenthistory),
            (SELECT max(ratechangedate)::date FROM humanresources.employeepayhistory)
        )
    ) / 7.0)::integer * 7 INTO employee_shift;

    RAISE NOTICE 'Moving employee dates forward by % days', employee_shift;

    UPDATE humanresources.employee
    SET birthdate = birthdate + employee_shift,
        hiredate = hiredate + employee_shift;

    UPDATE humanresources.employeedepartmenthistory
    SET startdate = startdate + employee_shift,
        enddate = enddate + employee_shift;

    UPDATE humanresources.employeepayhistory
    SET ratechangedate = ratechangedate + make_interval(days => employee_shift);
END;
$$;

-- Employees hired before they turned 18 are made older by whole years, so
-- they are 18 at hire. Each employee's first pay rate starts on their hire
-- date.
UPDATE humanresources.employee
SET birthdate = birthdate - make_interval(years => 18 - extract(year FROM age(hiredate, birthdate))::integer)
WHERE hiredate < birthdate + interval '18 years';

UPDATE humanresources.employeepayhistory AS pay
SET ratechangedate = employee.hiredate
FROM humanresources.employee AS employee
WHERE employee.businessentityid = pay.businessentityid
    AND pay.ratechangedate < employee.hiredate
    AND pay.ratechangedate = (
        SELECT min(ratechangedate) FROM humanresources.employeepayhistory WHERE businessentityid = pay.businessentityid
    );

-- Each customer's survey is on an older timeline too. Their first purchase
-- date becomes their first order, their birthdate moves forward by the same
-- number of whole years, and their purchases this year are recalculated.
WITH customer_orders AS (
    SELECT
        customer.personid,
        min(header.orderdate)::date AS first_order,
        coalesce(sum(header.subtotal) FILTER (WHERE header.orderdate >= date_trunc('year', current_date)), 0) AS purchases_this_year
    FROM sales.customer AS customer
    JOIN sales.salesorderheader AS header USING (customerid)
    WHERE customer.personid IS NOT NULL AND customer.storeid IS NULL
    GROUP BY customer.personid
),
surveys AS (
    SELECT
        person.businessentityid,
        person.demographics::text AS survey,
        customer_orders.first_order,
        customer_orders.purchases_this_year,
        round((customer_orders.first_order
            - substring(person.demographics::text FROM '<DateFirstPurchase>([0-9]{4}-[0-9]{2}-[0-9]{2})')::date) / 365.25)::integer AS years_behind
    FROM person.person AS person
    JOIN customer_orders ON customer_orders.personid = person.businessentityid
    WHERE person.demographics::text LIKE '<IndividualSurvey%<DateFirstPurchase>%'
)
UPDATE person.person AS person
SET demographics = regexp_replace(
    regexp_replace(
        regexp_replace(
            surveys.survey,
            '<DateFirstPurchase>[^<]*</DateFirstPurchase>',
            '<DateFirstPurchase>' || to_char(surveys.first_order, 'YYYY-MM-DD') || 'Z</DateFirstPurchase>'
        ),
        '<BirthDate>([0-9]{4}-[0-9]{2}-[0-9]{2})',
        '<BirthDate>' || to_char(
            substring(surveys.survey FROM '<BirthDate>([0-9]{4}-[0-9]{2}-[0-9]{2})')::date
                + make_interval(years => surveys.years_behind),
            'YYYY-MM-DD'
        )
    ),
    '<TotalPurchaseYTD>[^<]*</TotalPurchaseYTD>',
    '<TotalPurchaseYTD>' || round(surveys.purchases_this_year, 4) || '</TotalPurchaseYTD>'
)::xml
FROM surveys
WHERE surveys.businessentityid = person.businessentityid;

-- Some customers' surveys list more children living at home than children
-- in total; children at home are capped at the total.
UPDATE person.person
SET demographics = regexp_replace(
    demographics::text,
    '<NumberChildrenAtHome>[0-9]+</NumberChildrenAtHome>',
    '<NumberChildrenAtHome>' || substring(demographics::text FROM '<TotalChildren>([0-9]+)</TotalChildren>') || '</NumberChildrenAtHome>'
)::xml
WHERE demographics::text LIKE '<IndividualSurvey%'
    AND substring(demographics::text FROM '<NumberChildrenAtHome>([0-9]+)<')::integer
        > substring(demographics::text FROM '<TotalChildren>([0-9]+)<')::integer;

-- Only employees have adventure-works.com email addresses. Everyone else
-- keeps the name part of their address on a reserved example domain, which
-- cannot reach a real mailbox: customers and general contacts on example.com,
-- store and vendor contacts on their company's name under .example, cut
-- short where the address would pass the column's 50 characters.
UPDATE person.emailaddress AS email
SET emailaddress = split_part(email.emailaddress, '@', 1) || '@' || coalesce(
    (
        SELECT left(
            lower(regexp_replace(coalesce(store.name, vendor.name), '[^A-Za-z0-9]+', '', 'g')),
            50 - length(split_part(email.emailaddress, '@', 1)) - length('@.example')
        ) || '.example'
        FROM person.businessentitycontact AS contact
        LEFT JOIN sales.store AS store ON store.businessentityid = contact.businessentityid
        LEFT JOIN purchasing.vendor AS vendor ON vendor.businessentityid = contact.businessentityid
        WHERE contact.personid = email.businessentityid
            AND coalesce(store.name, vendor.name) IS NOT NULL
        LIMIT 1
    ),
    'example.com'
)
FROM person.person AS person
WHERE person.businessentityid = email.businessentityid
    AND person.persontype NOT IN ('EM', 'SP');

-- Some work order operations end after their work order does; those work
-- orders end with their last operation.
UPDATE production.workorder AS work_order
SET enddate = last_operation.enddate
FROM (
    SELECT workorderid, max(actualenddate) AS enddate
    FROM production.workorderrouting
    GROUP BY workorderid
) AS last_operation
WHERE last_operation.workorderid = work_order.workorderid
    AND work_order.enddate < last_operation.enddate;

-- Products keep selling after Microsoft's sell end dates; those dates move to
-- the day after the product's last sale.
UPDATE production.product AS product
SET sellenddate = last_sale.orderdate + interval '1 day'
FROM (
    SELECT detail.productid, max(header.orderdate) AS orderdate
    FROM sales.salesorderdetail AS detail
    JOIN sales.salesorderheader AS header USING (salesorderid)
    GROUP BY detail.productid
) AS last_sale
WHERE last_sale.productid = product.productid
    AND product.sellenddate < last_sale.orderdate;

-- Products are still made after Microsoft's sell end dates; those dates move
-- to the end of the product's last work order.
UPDATE production.product AS product
SET sellenddate = last_work_order.enddate
FROM (
    SELECT productid, max(enddate) AS enddate
    FROM production.workorder
    GROUP BY productid
) AS last_work_order
WHERE last_work_order.productid = product.productid
    AND product.sellenddate < last_work_order.enddate;

-- Each product's last list price and standard cost period lasts until the
-- product's sell end date, so every order line has a price and a cost for
-- its order date.
UPDATE production.productlistpricehistory AS period
SET enddate = product.sellenddate
FROM production.product AS product
WHERE product.productid = period.productid
    AND period.enddate < coalesce(product.sellenddate, 'infinity')
    AND period.startdate = (
        SELECT max(startdate) FROM production.productlistpricehistory WHERE productid = period.productid
    );

UPDATE production.productcosthistory AS period
SET enddate = product.sellenddate
FROM production.product AS product
WHERE product.productid = period.productid
    AND period.enddate < coalesce(product.sellenddate, 'infinity')
    AND period.startdate = (
        SELECT max(startdate) FROM production.productcosthistory WHERE productid = period.productid
    );

-- Some products are made, as bike components, before they go on sale on
-- their own. Their first standard cost period starts on their first work
-- order, so every work order has a cost for its start date.
UPDATE production.productcosthistory AS period
SET startdate = first_work_order.startdate
FROM (
    SELECT productid, min(startdate)::date AS startdate
    FROM production.workorder
    GROUP BY productid
) AS first_work_order
WHERE first_work_order.productid = period.productid
    AND first_work_order.startdate < period.startdate
    AND period.startdate = (
        SELECT min(startdate) FROM production.productcosthistory WHERE productid = period.productid
    );

-- Vendors' last receipt dates are on an older timeline than the purchase
-- orders. Each becomes the latest shipment date of that vendor's purchase
-- orders for the product. Purchase order lines due before their order date
-- are due after the vendor's average lead time for the product.
UPDATE purchasing.productvendor AS product_vendor
SET lastreceiptdate = last_shipment.shipdate
FROM (
    SELECT detail.productid, header.vendorid, max(header.shipdate) AS shipdate
    FROM purchasing.purchaseorderdetail AS detail
    JOIN purchasing.purchaseorderheader AS header USING (purchaseorderid)
    GROUP BY detail.productid, header.vendorid
) AS last_shipment
WHERE last_shipment.productid = product_vendor.productid
    AND last_shipment.vendorid = product_vendor.businessentityid;

UPDATE purchasing.purchaseorderdetail AS detail
SET duedate = header.orderdate + make_interval(days => product_vendor.averageleadtime)
FROM purchasing.purchaseorderheader AS header, purchasing.productvendor AS product_vendor
WHERE header.purchaseorderid = detail.purchaseorderid
    AND product_vendor.productid = detail.productid
    AND product_vendor.businessentityid = header.vendorid
    AND detail.duedate < header.orderdate;

-- Every purchase order whose goods were received is complete. Received lines
-- with no stock movement get one. Each purchase stock movement is dated on
-- the order's shipment date and adds the received quantity less the rejected
-- quantity; lines where everything was rejected add nothing. A stock
-- movement's line number is the line's position within its order.
UPDATE purchasing.purchaseorderheader AS header
SET status = 4
WHERE header.status <> 4
    AND EXISTS (
        SELECT FROM purchasing.purchaseorderdetail AS detail
        WHERE detail.purchaseorderid = header.purchaseorderid AND detail.receivedqty > 0
    );

CREATE TEMPORARY TABLE purchase_lines AS
SELECT
    detail.*,
    header.shipdate,
    row_number() OVER (PARTITION BY detail.purchaseorderid ORDER BY detail.purchaseorderdetailid)::integer AS line_number
FROM purchasing.purchaseorderdetail AS detail
JOIN purchasing.purchaseorderheader AS header USING (purchaseorderid);

INSERT INTO production.transactionhistory (productid, referenceorderid, referenceorderlineid, transactiondate, transactiontype, quantity, actualcost, modifieddate)
SELECT line.productid, line.purchaseorderid, line.line_number, line.shipdate, 'P', line.receivedqty, line.unitprice, line.shipdate
FROM purchase_lines AS line
WHERE line.receivedqty > 0
    AND NOT EXISTS (
        SELECT FROM production.transactionhistory AS movement
        WHERE movement.transactiontype = 'P' AND movement.referenceorderid = line.purchaseorderid AND movement.referenceorderlineid = line.line_number
    )
    AND NOT EXISTS (
        SELECT FROM production.transactionhistoryarchive AS movement
        WHERE movement.transactiontype = 'P' AND movement.referenceorderid = line.purchaseorderid AND movement.referenceorderlineid = line.line_number
    );

UPDATE production.transactionhistory AS movement
SET transactiondate = line.shipdate, modifieddate = line.shipdate, quantity = line.receivedqty - line.rejectedqty
FROM purchase_lines AS line
WHERE movement.transactiontype = 'P' AND line.purchaseorderid = movement.referenceorderid AND line.line_number = movement.referenceorderlineid;

UPDATE production.transactionhistoryarchive AS movement
SET transactiondate = line.shipdate, modifieddate = line.shipdate, quantity = line.receivedqty - line.rejectedqty
FROM purchase_lines AS line
WHERE movement.transactiontype = 'P' AND line.purchaseorderid = movement.referenceorderid AND line.line_number = movement.referenceorderlineid;

DROP TABLE purchase_lines;

-- Vendors with a purchase order in the last twelve months are active.
UPDATE purchasing.vendor AS vendor
SET activeflag = true
WHERE NOT vendor.activeflag
    AND EXISTS (
        SELECT FROM purchasing.purchaseorderheader AS header
        WHERE header.vendorid = vendor.businessentityid AND header.orderdate >= current_date - interval '12 months'
    );

-- Work order stock movements add the units made less the units scrapped.
UPDATE production.transactionhistory AS movement
SET quantity = work_order.orderqty - work_order.scrappedqty
FROM production.workorder AS work_order
WHERE movement.transactiontype = 'W' AND work_order.workorderid = movement.referenceorderid;

UPDATE production.transactionhistoryarchive AS movement
SET quantity = work_order.orderqty - work_order.scrappedqty
FROM production.workorder AS work_order
WHERE movement.transactiontype = 'W' AND work_order.workorderid = movement.referenceorderid;

DELETE FROM production.transactionhistory WHERE quantity = 0;
DELETE FROM production.transactionhistoryarchive WHERE quantity = 0;

-- Stock movements that now fall on or after the current stock history's
-- first day move into it, so the archive keeps only older movements.
INSERT INTO production.transactionhistory
SELECT * FROM production.transactionhistoryarchive
WHERE transactiondate >= (SELECT min(transactiondate) FROM production.transactionhistory WHERE transactiontype <> 'P');

DELETE FROM production.transactionhistoryarchive
WHERE transactiondate >= (SELECT min(transactiondate) FROM production.transactionhistory WHERE transactiontype <> 'P');

-- Credit card expiry dates are on an older timeline than the orders. Every
-- card moves forward by the same number of whole years, the fewest that keep
-- each card valid on the last order paid with it.
UPDATE sales.creditcard
SET expyear = expyear + (
    SELECT ceil(max(
        (extract(year FROM last_use.orderdate) * 12 + extract(month FROM last_use.orderdate))
        - (card.expyear * 12 + card.expmonth)
    ) / 12.0)::integer
    FROM sales.creditcard AS card
    JOIN (
        SELECT creditcardid, max(orderdate) AS orderdate
        FROM sales.salesorderheader
        GROUP BY creditcardid
    ) AS last_use USING (creditcardid)
);

-- Job candidates' applications and résumés are on an older timeline too. An
-- application is dated four weeks before the hire for candidates who became
-- employees, and moves forward by whole years to the latest date before today
-- for the others. Each résumé's dates move forward by whole years so its
-- latest end date falls as close as possible before the application.
WITH application AS (
    SELECT
        candidate.jobcandidateid,
        coalesce(
            employee.hiredate - 28,
            candidate.modifieddate + make_interval(years => extract(year FROM age(current_date - 1, candidate.modifieddate))::integer)
        )::timestamp AS date
    FROM humanresources.jobcandidate AS candidate
    LEFT JOIN humanresources.employee AS employee USING (businessentityid)
),
resume_shift AS (
    SELECT
        application.jobcandidateid,
        application.date,
        extract(year FROM age(application.date, max(end_date.match[1]::date)))::integer AS years
    FROM application
    JOIN humanresources.jobcandidate AS candidate USING (jobcandidateid)
    CROSS JOIN LATERAL regexp_matches(candidate.resume::text, 'EndDate>([0-9]{4}-[0-9]{2}-[0-9]{2})', 'g') AS end_date(match)
    GROUP BY application.jobcandidateid, application.date
)
UPDATE humanresources.jobcandidate AS candidate
SET
    modifieddate = resume_shift.date,
    resume = (
        SELECT string_agg(
            CASE WHEN piece.ordinality % 2 = 0
                THEN to_char(piece.value::date + make_interval(years => resume_shift.years), 'YYYY-MM-DD')
                ELSE piece.value
            END,
            '' ORDER BY piece.ordinality
        )
        FROM regexp_split_to_table(
            regexp_replace(candidate.resume::text, '(Date>)([0-9]{4}-[0-9]{2}-[0-9]{2})', '\1' || chr(1) || '\2' || chr(1), 'g'),
            chr(1)
        ) WITH ORDINALITY AS piece(value, ordinality)
    )::xml
FROM resume_shift
WHERE resume_shift.jobcandidateid = candidate.jobcandidateid;

-- Product reviews are dated before their products went on sale. Each review
-- moves to between three days and three weeks after an order of that
-- product, picked by a hash of the review from its online orders (or its
-- reseller orders if it has none), and no later than yesterday.
UPDATE production.productreview AS review
SET
    reviewdate = least(chosen.orderdate + make_interval(days => 3 + chosen.pick % 19), current_date - 1),
    modifieddate = least(chosen.orderdate + make_interval(days => 3 + chosen.pick % 19), current_date - 1)
FROM (
    SELECT review.productreviewid, sale.orderdate, sale.pick
    FROM production.productreview AS review
    CROSS JOIN LATERAL (
        SELECT
            header.orderdate,
            ('x' || substr(md5('review-' || review.productreviewid), 1, 7))::bit(28)::integer AS pick
        FROM sales.salesorderdetail AS detail
        JOIN sales.salesorderheader AS header USING (salesorderid)
        WHERE detail.productid = review.productid
        ORDER BY header.onlineorderflag DESC, md5(review.productreviewid || '-' || detail.salesorderdetailid)
        LIMIT 1
    ) AS sale
) AS chosen
WHERE chosen.productreviewid = review.productreviewid;

-- Exchange rates continue to the last order, at each currency's last rate.
SELECT setval(pg_get_serial_sequence('sales.currencyrate', 'currencyrateid'), max(currencyrateid)) FROM sales.currencyrate \gset

INSERT INTO sales.currencyrate (currencyratedate, fromcurrencycode, tocurrencycode, averagerate, endofdayrate, modifieddate)
SELECT day, last_rate.fromcurrencycode, last_rate.tocurrencycode, last_rate.averagerate, last_rate.endofdayrate, day
FROM (
    SELECT DISTINCT ON (fromcurrencycode, tocurrencycode) *
    FROM sales.currencyrate
    ORDER BY fromcurrencycode, tocurrencycode, currencyratedate DESC
) AS last_rate
CROSS JOIN LATERAL generate_series(
    last_rate.currencyratedate + interval '1 day',
    (SELECT max(orderdate) FROM sales.salesorderheader),
    interval '1 day'
) AS day;

-- Every order shipped outside the United States points to the rate from US
-- dollars to its country's currency on its order date; orders shipped within
-- the United States point to none.
CREATE TEMPORARY TABLE country_currency (countryregioncode text PRIMARY KEY, currencycode text NOT NULL);

INSERT INTO country_currency VALUES
    ('AU', 'AUD'),
    ('CA', 'CAD'),
    ('DE', 'EUR'),
    ('FR', 'EUR'),
    ('GB', 'GBP');

DO $$
BEGIN
    IF EXISTS (
        SELECT FROM sales.salesorderheader AS header
        JOIN person.address AS address ON address.addressid = header.shiptoaddressid
        JOIN person.stateprovince AS province USING (stateprovinceid)
        WHERE province.countryregioncode <> 'US'
            AND province.countryregioncode NOT IN (SELECT countryregioncode FROM country_currency)
    ) THEN
        RAISE EXCEPTION 'Every country orders ship to needs a currency';
    END IF;
END;
$$;

UPDATE sales.salesorderheader AS header
SET currencyrateid = (
    SELECT rate.currencyrateid
    FROM person.address AS address
    JOIN person.stateprovince AS province USING (stateprovinceid)
    JOIN country_currency USING (countryregioncode)
    JOIN sales.currencyrate AS rate
        ON rate.fromcurrencycode = 'USD'
        AND rate.tocurrencycode = country_currency.currencycode
        AND rate.currencyratedate::date = header.orderdate::date
    WHERE address.addressid = header.shiptoaddressid
);

DROP TABLE country_currency;

-- Stored year-to-date and last-year totals are recalculated from the orders.
-- Cost is each order line's quantity at the product's standard cost on the
-- order date.
WITH order_lines AS (
    SELECT
        header.territoryid,
        header.salespersonid,
        header.orderdate,
        detail.unitprice * (1 - detail.unitpricediscount) * detail.orderqty AS amount,
        detail.orderqty * cost.standardcost AS cost
    FROM sales.salesorderheader AS header
    JOIN sales.salesorderdetail AS detail USING (salesorderid)
    LEFT JOIN production.productcosthistory AS cost
        ON cost.productid = detail.productid
        AND header.orderdate >= cost.startdate
        AND (cost.enddate IS NULL OR header.orderdate < cost.enddate + interval '1 day')
    WHERE header.orderdate >= date_trunc('year', current_date) - interval '1 year'
),
territory_totals AS (
    SELECT
        territoryid,
        coalesce(sum(amount) FILTER (WHERE orderdate >= date_trunc('year', current_date)), 0) AS sales_this_year,
        coalesce(sum(amount) FILTER (WHERE orderdate < date_trunc('year', current_date)), 0) AS sales_last_year,
        coalesce(sum(cost) FILTER (WHERE orderdate >= date_trunc('year', current_date)), 0) AS cost_this_year,
        coalesce(sum(cost) FILTER (WHERE orderdate < date_trunc('year', current_date)), 0) AS cost_last_year
    FROM order_lines
    GROUP BY territoryid
)
UPDATE sales.salesterritory AS territory
SET salesytd = coalesce(totals.sales_this_year, 0),
    saleslastyear = coalesce(totals.sales_last_year, 0),
    costytd = coalesce(totals.cost_this_year, 0),
    costlastyear = coalesce(totals.cost_last_year, 0)
FROM sales.salesterritory AS all_territories
LEFT JOIN territory_totals AS totals USING (territoryid)
WHERE all_territories.territoryid = territory.territoryid;

UPDATE sales.salesperson AS salesperson
SET salesytd = coalesce((
        SELECT sum(subtotal) FROM sales.salesorderheader
        WHERE salespersonid = salesperson.businessentityid AND orderdate >= date_trunc('year', current_date)
    ), 0),
    saleslastyear = coalesce((
        SELECT sum(subtotal) FROM sales.salesorderheader
        WHERE salespersonid = salesperson.businessentityid
            AND orderdate >= date_trunc('year', current_date) - interval '1 year'
            AND orderdate < date_trunc('year', current_date)
    ), 0);

-- Some salespeople take orders in territories they have no assignment for at
-- the time: the regional sales managers have none at all, and one sales
-- representative's assignment ends while they keep selling there. Ended
-- assignments are extended to cover the later orders (left open if it is the
-- salesperson's current territory), and the remaining orders get an open
-- assignment from the first order in that territory.
CREATE TEMPORARY TABLE uncovered_orders AS
SELECT header.salespersonid, header.territoryid, min(header.orderdate) AS first_order, max(header.orderdate) AS last_order
FROM sales.salesorderheader AS header
WHERE header.salespersonid IS NOT NULL
    AND NOT EXISTS (
        SELECT FROM sales.salesterritoryhistory AS assignment
        WHERE assignment.businessentityid = header.salespersonid
            AND header.orderdate >= assignment.startdate
            AND (assignment.enddate IS NULL OR header.orderdate <= assignment.enddate)
    )
GROUP BY header.salespersonid, header.territoryid;

UPDATE sales.salesterritoryhistory AS assignment
SET enddate = CASE WHEN salesperson.territoryid = assignment.territoryid THEN NULL ELSE uncovered.last_order END
FROM uncovered_orders AS uncovered
JOIN sales.salesperson AS salesperson ON salesperson.businessentityid = uncovered.salespersonid
WHERE assignment.businessentityid = uncovered.salespersonid
    AND assignment.territoryid = uncovered.territoryid
    AND assignment.enddate < uncovered.first_order
    AND assignment.startdate = (
        SELECT max(latest.startdate) FROM sales.salesterritoryhistory AS latest
        WHERE latest.businessentityid = assignment.businessentityid AND latest.territoryid = assignment.territoryid
    );

INSERT INTO sales.salesterritoryhistory (businessentityid, territoryid, startdate, enddate, modifieddate)
SELECT uncovered.salespersonid, uncovered.territoryid, uncovered.first_order, NULL, uncovered.first_order
FROM uncovered_orders AS uncovered
WHERE NOT EXISTS (
    SELECT FROM sales.salesterritoryhistory AS assignment
    WHERE assignment.businessentityid = uncovered.salespersonid
        AND assignment.territoryid = uncovered.territoryid
        AND assignment.startdate <= uncovered.first_order
        AND (assignment.enddate IS NULL OR assignment.enddate >= uncovered.last_order)
);

DROP TABLE uncovered_orders;

-- A salesperson's territory is their current assignment, for those with one;
-- the regional sales managers, with several, keep none. Each store's
-- salesperson is the one who took its latest order.
UPDATE sales.salesperson AS salesperson
SET territoryid = current_assignment.territoryid
FROM (
    SELECT businessentityid, min(territoryid) AS territoryid
    FROM sales.salesterritoryhistory
    WHERE enddate IS NULL
    GROUP BY businessentityid
    HAVING count(*) = 1
) AS current_assignment
WHERE current_assignment.businessentityid = salesperson.businessentityid
    AND salesperson.territoryid IS DISTINCT FROM current_assignment.territoryid;

UPDATE sales.store AS store
SET salespersonid = latest_order.salespersonid
FROM (
    SELECT DISTINCT ON (customer.storeid) customer.storeid, header.salespersonid
    FROM sales.salesorderheader AS header
    JOIN sales.customer AS customer USING (customerid)
    WHERE customer.storeid IS NOT NULL
    ORDER BY customer.storeid, header.orderdate DESC, header.salesorderid DESC
) AS latest_order
WHERE latest_order.storeid = store.businessentityid
    AND store.salespersonid IS DISTINCT FROM latest_order.salespersonid;

-- Quotas start on the first day of the quarter they fall in, and each
-- salesperson's yearly quota is the sum of their latest four quarterly
-- quotas.
UPDATE sales.salespersonquotahistory
SET quotadate = date_trunc('quarter', quotadate);

UPDATE sales.salesperson AS salesperson
SET salesquota = latest_year.salesquota
FROM (
    SELECT businessentityid, sum(salesquota) AS salesquota
    FROM (
        SELECT businessentityid, salesquota, row_number() OVER (PARTITION BY businessentityid ORDER BY quotadate DESC) AS recency
        FROM sales.salespersonquotahistory
    ) AS quotas
    WHERE recency <= 4
    GROUP BY businessentityid
) AS latest_year
WHERE latest_year.businessentityid = salesperson.businessentityid;

-- Microsoft's sales by fiscal year data leaves out salespeople without a
-- current territory, which drops the regional sales managers. It keeps them,
-- with an empty territory.
CREATE OR REPLACE VIEW sales.vsalespersonsalesbyfiscalyearsdata AS
SELECT salespersonid, fullname, jobtitle, salesterritory, sum(subtotal) AS salestotal, fiscalyear
FROM (
    SELECT
        header.salespersonid,
        person.firstname || ' ' || coalesce(person.middlename || ' ', '') || person.lastname AS fullname,
        employee.jobtitle,
        territory.name AS salesterritory,
        header.subtotal,
        extract(year FROM header.orderdate + interval '6 months') AS fiscalyear
    FROM sales.salesperson AS salesperson
    JOIN sales.salesorderheader AS header ON header.salespersonid = salesperson.businessentityid
    LEFT JOIN sales.salesterritory AS territory ON territory.territoryid = salesperson.territoryid
    JOIN humanresources.employee AS employee ON employee.businessentityid = header.salespersonid
    JOIN person.person AS person ON person.businessentityid = salesperson.businessentityid
) AS granular
GROUP BY salespersonid, fullname, jobtitle, salesterritory, fiscalyear;

-- The salespeople's sales by fiscal year view has one column per fiscal year,
-- fixed to the years of Microsoft's original orders. It is rebuilt with one
-- column for each fiscal year that has orders taken by salespeople.
DO $$
DECLARE
    fiscal_years integer[];
BEGIN
    SELECT array_agg(fiscal_year ORDER BY fiscal_year) INTO fiscal_years
    FROM generate_series(
        (SELECT min(extract(year FROM orderdate + interval '6 months'))::integer FROM sales.salesorderheader WHERE salespersonid IS NOT NULL),
        (SELECT max(extract(year FROM orderdate + interval '6 months'))::integer FROM sales.salesorderheader WHERE salespersonid IS NOT NULL)
    ) AS fiscal_year;

    DROP VIEW sales.vsalespersonsalesbyfiscalyears;

    EXECUTE format(
        $view$
        CREATE VIEW sales.vsalespersonsalesbyfiscalyears AS
        SELECT *
        FROM crosstab(
            'SELECT salespersonid, fullname, jobtitle, salesterritory, fiscalyear, salestotal
             FROM sales.vsalespersonsalesbyfiscalyearsdata
             ORDER BY 2, 4',
            %L
        ) AS salestotal("SalesPersonID" integer, "FullName" text, "JobTitle" text, "SalesTerritory" text, %s)
        $view$,
        format('SELECT unnest(%L::text[])', fiscal_years::text[]),
        (SELECT string_agg(format('%I numeric', year::text), ', ') FROM unnest(fiscal_years) AS year)
    );
END;
$$;

SELECT format(
    'SELECT setval(%L, max(%I)) FROM %s',
    sequence.oid::regclass, owned_column.attname, owned_column.attrelid::regclass
)
FROM pg_class AS sequence
JOIN pg_depend AS dependency ON dependency.objid = sequence.oid
    AND dependency.classid = 'pg_class'::regclass AND dependency.refclassid = 'pg_class'::regclass
    AND dependency.deptype = 'a'
JOIN pg_attribute AS owned_column ON owned_column.attrelid = dependency.refobjid AND owned_column.attnum = dependency.refobjsubid
WHERE sequence.relkind = 'S'
\gexec
