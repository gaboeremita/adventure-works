-- Fills the warehouse.
--
-- Sales, customers, resellers, products, promotions, employees, quotas and
-- currency rates come from the operational database, read through
-- postgres_fdw, so the warehouse agrees with it. Accounts, organisations,
-- department groups, scenarios, currencies, finance, call centre and survey
-- data come from Microsoft's AdventureWorksDW files, which the setup saves in
-- /warehouse-data on the database server.
--
-- The load-warehouse command creates the foreign server named operational,
-- pointing at the operational database, before it runs this file.
--
-- Microsoft's files are on an older timeline than the operational data. The
-- same sales orders appear in both, so their difference in order date maps
-- every finance and survey date onto the operational timeline.
--
-- Microsoft's finance data has actuals for three years but budgets for nine
-- months only, and no forecast. Its last posting (28 December 2013, 33 rows
-- where other months have about 1,150) is incomplete and left out. Its trade
-- sales and standard cost of sales are replaced by totals from the sales
-- facts, and the United Kingdom, which it lacks, is added as an organisation.
--
-- Budgets are generated for every actual that Microsoft gives no budget for:
-- the actual, adjusted by a fixed lean per department group (up to 10% either
-- way) and a variation per row (up to 5% either way), so some departments end
-- up over budget and some under. Months after the latest actual, up to the end
-- of the current fiscal year, are budgeted from the same month a year earlier,
-- times a planned growth target per organisation (3% to 12%), with the same
-- lean and variation.
--
-- Forecasts cover the current fiscal year: the actual where the month is
-- closed, otherwise the budget scaled by how actuals compared to budget so
-- far this year for that organisation and department group (between 0.8 and
-- 1.2).
--
-- Generated values use hashes of their keys, so every rebuild produces the
-- same numbers.
--
-- Microsoft's call centre data covers 30 days, and its dates are one day later
-- than their weekday and holiday labels. It is moved by whole weeks less one
-- day, which puts the labels on the right days, to end by the last sales
-- order. Its orders are scaled so a day averages a fifth of the online orders
-- per day over the last 90 days.
--
-- Work orders, purchase orders, vendors and stock come from the operational
-- database. It keeps one quantity per product and location, without the day it
-- was counted, so the stock is dated on the day of the load.
--
-- Survey responses keep Microsoft's customers. Each one names a product
-- subcategory the customer bought online, picked from their order lines, and
-- is dated one to fourteen days after that order.
--
-- The fiscal year runs from July to June and is named after the year it ends.

-- Operational database

-- The operational tables use these types from the PostgreSQL port; the
-- imported foreign tables need them to exist here too.
CREATE DOMAIN public."OrderNumber" AS character varying(25);
CREATE DOMAIN public."AccountNumber" AS character varying(15);
CREATE DOMAIN public."Flag" AS boolean NOT NULL;
CREATE DOMAIN public."NameStyle" AS boolean NOT NULL;
CREATE DOMAIN public."Name" AS character varying(50);
CREATE DOMAIN public."Phone" AS character varying(25);

CREATE SCHEMA source_person;
CREATE SCHEMA source_humanresources;
CREATE SCHEMA source_production;
CREATE SCHEMA source_purchasing;
CREATE SCHEMA source_sales;
IMPORT FOREIGN SCHEMA person FROM SERVER operational INTO source_person;
IMPORT FOREIGN SCHEMA humanresources FROM SERVER operational INTO source_humanresources;
IMPORT FOREIGN SCHEMA production FROM SERVER operational INTO source_production;
IMPORT FOREIGN SCHEMA purchasing FROM SERVER operational INTO source_purchasing;
IMPORT FOREIGN SCHEMA sales FROM SERVER operational INTO source_sales;

-- Microsoft's AdventureWorksDW files

CREATE SCHEMA staging;

CREATE TABLE staging.dimcurrency (currencykey integer, currencyalternatekey text, currencyname text);
CREATE TABLE staging.dimaccount (
    accountkey integer, parentaccountkey integer, accountcodealternatekey integer,
    parentaccountcodealternatekey integer, accountdescription text, accounttype text,
    operator text, custommembers text, valuetype text, custommemberoptions text
);
CREATE TABLE staging.dimorganization (
    organizationkey integer, parentorganizationkey integer, percentageofownership text,
    organizationname text, currencykey integer
);
CREATE TABLE staging.dimdepartmentgroup (departmentgroupkey integer, parentdepartmentgroupkey integer, departmentgroupname text);
CREATE TABLE staging.dimscenario (scenariokey integer, scenarioname text);
CREATE TABLE staging.factfinance (
    financekey integer, datekey integer, organizationkey integer, departmentgroupkey integer,
    scenariokey integer, accountkey integer, amount double precision, date timestamp
);
CREATE TABLE staging.factcallcenter (
    factcallcenterid integer, datekey integer, wagetype text, shift text,
    leveloneoperators smallint, leveltwooperators smallint, totaloperators smallint,
    calls integer, automaticresponses integer, orders integer, issuesraised smallint,
    averagetimeperissue smallint, servicegrade double precision, date timestamp
);
CREATE TABLE staging.factsurveyresponse (
    surveyresponsekey integer, datekey integer, customerkey integer, productcategorykey integer,
    englishproductcategoryname text, productsubcategorykey integer,
    englishproductsubcategoryname text, date timestamp
);
CREATE TABLE staging.internetsalesdates (salesordernumber text, orderdate timestamp);

COPY staging.dimcurrency FROM '/warehouse-data/DimCurrency.csv' WITH (DELIMITER '|', NULL '');
COPY staging.dimaccount FROM '/warehouse-data/DimAccount.csv' WITH (DELIMITER '|', NULL '');
COPY staging.dimorganization FROM '/warehouse-data/DimOrganization.csv' WITH (DELIMITER '|', NULL '');
COPY staging.dimdepartmentgroup FROM '/warehouse-data/DimDepartmentGroup.csv' WITH (DELIMITER '|', NULL '');
COPY staging.dimscenario FROM '/warehouse-data/DimScenario.csv' WITH (DELIMITER '|', NULL '');
COPY staging.factfinance FROM '/warehouse-data/FactFinance.csv' WITH (DELIMITER '|', NULL '');
COPY staging.factcallcenter FROM '/warehouse-data/FactCallCenter.csv' WITH (DELIMITER '|', NULL '');
COPY staging.factsurveyresponse FROM '/warehouse-data/FactSurveyResponse.csv' WITH (DELIMITER '|', NULL '');
COPY staging.internetsalesdates FROM '/warehouse-data/InternetSalesDates.csv' WITH (DELIMITER '|', NULL '');

-- Timeline

CREATE TABLE staging.timeline AS
WITH offsets AS (
    SELECT DISTINCT header.orderdate::date - dates.orderdate::date AS offset_days
    FROM staging.internetsalesdates AS dates
    JOIN source_sales.salesorderheader AS header ON 'SO' || header.salesorderid = dates.salesordernumber
)
SELECT
    (SELECT min(offset_days) FROM offsets) AS microsoft_offset_days,
    (SELECT count(*) FROM offsets) AS distinct_offsets,
    greatest(
        (SELECT max(orderdate) FROM source_sales.salesorderheader),
        (SELECT max(shipdate) FROM source_sales.salesorderheader),
        (SELECT max(orderdate) FROM source_purchasing.purchaseorderheader),
        (SELECT max(shipdate) FROM source_purchasing.purchaseorderheader),
        (SELECT max(transactiondate) FROM source_production.transactionhistory)
    )::date AS latest_activity,
    extract(year FROM current_date + interval '6 months')::integer AS current_fiscal_year;

DO $$
BEGIN
    IF (SELECT distinct_offsets FROM staging.timeline) <> 1 THEN
        RAISE EXCEPTION 'Microsoft''s sales orders are not a constant number of days from the operational ones';
    END IF;
END;
$$;

CREATE FUNCTION pg_temp.datekey(value timestamp) RETURNS integer
LANGUAGE sql IMMUTABLE
RETURN to_char(value, 'YYYYMMDD')::integer;

CREATE FUNCTION pg_temp.fiscal_year(value timestamp) RETURNS integer
LANGUAGE sql IMMUTABLE
RETURN extract(year FROM value + interval '6 months')::integer;

CREATE FUNCTION pg_temp.unit_hash(key text) RETURNS double precision
LANGUAGE sql IMMUTABLE
RETURN (hashtext(key)::bigint + 2147483648) / 4294967296.0;

-- Date dimension

INSERT INTO dimdate
SELECT
    pg_temp.datekey(day),
    day::date,
    extract(dow FROM day) + 1,
    trim(to_char(day, 'Day')),
    extract(day FROM day),
    extract(doy FROM day),
    (extract(doy FROM day)::integer + extract(dow FROM date_trunc('year', day))::integer - 1) / 7 + 1,
    trim(to_char(day, 'Month')),
    extract(month FROM day),
    extract(quarter FROM day),
    extract(year FROM day),
    CASE WHEN extract(month FROM day) <= 6 THEN 1 ELSE 2 END,
    extract(quarter FROM day + interval '6 months'),
    pg_temp.fiscal_year(day),
    CASE WHEN extract(month FROM day + interval '6 months') <= 6 THEN 1 ELSE 2 END
FROM generate_series(
    date_trunc('year', (SELECT min(orderdate) FROM source_sales.salesorderheader)),
    make_date((SELECT current_fiscal_year FROM staging.timeline) + 1, 12, 31)::timestamp,
    interval '1 day'
) AS day;

-- Reference dimensions from Microsoft's files

INSERT INTO dimcurrency SELECT currencykey, currencyalternatekey, currencyname FROM staging.dimcurrency;
INSERT INTO dimaccount SELECT * FROM staging.dimaccount ORDER BY accountkey;
INSERT INTO dimorganization SELECT * FROM staging.dimorganization ORDER BY parentorganizationkey NULLS FIRST, organizationkey;

-- Microsoft's organisations have no counterpart for the United Kingdom sales
-- territory.
INSERT INTO dimorganization (organizationkey, parentorganizationkey, percentageofownership, organizationname, currencykey)
SELECT 15, organizationkey, '1', 'United Kingdom', (SELECT currencykey FROM dimcurrency WHERE currencyalternatekey = 'GBP')
FROM dimorganization
WHERE organizationname = 'European Operations';
INSERT INTO dimdepartmentgroup SELECT * FROM staging.dimdepartmentgroup ORDER BY parentdepartmentgroupkey NULLS FIRST;
INSERT INTO dimscenario SELECT * FROM staging.dimscenario;

-- Dimensions from the operational database

INSERT INTO dimsalesterritory
SELECT territory.territoryid, territory.territoryid, territory.name, country.name, territory."group"
FROM source_sales.salesterritory AS territory
JOIN source_person.countryregion AS country USING (countryregioncode);

INSERT INTO dimgeography (
    city, stateprovincecode, stateprovincename, countryregioncode,
    englishcountryregionname, postalcode, salesterritorykey
)
SELECT DISTINCT
    address.city,
    trim(state.stateprovincecode),
    state.name,
    state.countryregioncode,
    country.name,
    address.postalcode,
    state.territoryid
FROM source_person.address AS address
JOIN source_person.stateprovince AS state USING (stateprovinceid)
JOIN source_person.countryregion AS country USING (countryregioncode);

CREATE TABLE staging.addresses AS
SELECT
    link.businessentityid,
    addresstype.name AS addresstype,
    address.addressline1,
    address.addressline2,
    geography.geographykey
FROM source_person.businessentityaddress AS link
JOIN source_person.addresstype AS addresstype USING (addresstypeid)
JOIN source_person.address AS address USING (addressid)
JOIN source_person.stateprovince AS state USING (stateprovinceid)
JOIN dimgeography AS geography
    ON geography.city = address.city
    AND geography.stateprovincecode = trim(state.stateprovincecode)
    AND geography.countryregioncode = state.countryregioncode
    AND geography.postalcode = address.postalcode;

INSERT INTO dimcustomer
SELECT
    customer.customerid,
    address.geographykey,
    'AW' || lpad(customer.customerid::text, 8, '0'),
    person.title,
    person.firstname,
    person.middlename,
    person.lastname,
    person.suffix,
    survey.birthdate,
    survey.maritalstatus,
    survey.gender,
    (SELECT min(emailaddress) FROM source_person.emailaddress WHERE businessentityid = person.businessentityid),
    (SELECT min(phonenumber) FROM source_person.personphone WHERE businessentityid = person.businessentityid),
    address.addressline1,
    address.addressline2,
    survey.yearlyincome,
    survey.totalchildren,
    survey.numberchildrenathome,
    survey.education,
    survey.occupation,
    survey.homeownerflag,
    survey.numbercarsowned,
    survey.commutedistance,
    survey.datefirstpurchase
FROM source_sales.customer AS customer
JOIN source_person.person AS person ON person.businessentityid = customer.personid
LEFT JOIN staging.addresses AS address ON address.businessentityid = person.businessentityid AND address.addresstype = 'Home'
CROSS JOIN LATERAL xmltable(
    XMLNAMESPACES ('http://schemas.microsoft.com/sqlserver/2004/07/adventure-works/IndividualSurvey' AS survey),
    '/survey:IndividualSurvey' PASSING person.demographics
    COLUMNS
        birthdate date PATH 'substring(survey:BirthDate, 1, 10)',
        maritalstatus char(1) PATH 'survey:MaritalStatus',
        gender char(1) PATH 'survey:Gender',
        yearlyincome text PATH 'survey:YearlyIncome',
        totalchildren smallint PATH 'survey:TotalChildren',
        numberchildrenathome smallint PATH 'survey:NumberChildrenAtHome',
        education text PATH 'survey:Education',
        occupation text PATH 'survey:Occupation',
        homeownerflag boolean PATH 'survey:HomeOwnerFlag = 1',
        numbercarsowned smallint PATH 'survey:NumberCarsOwned',
        commutedistance text PATH 'survey:CommuteDistance',
        datefirstpurchase date PATH 'substring(survey:DateFirstPurchase, 1, 10)'
) AS survey
WHERE customer.storeid IS NULL;

INSERT INTO dimreseller
SELECT
    store.businessentityid,
    address.geographykey,
    (SELECT 'AW' || lpad(min(customerid)::text, 8, '0') FROM source_sales.customer WHERE storeid = store.businessentityid),
    store.name,
    CASE survey.businesstype
        WHEN 'BM' THEN 'Value Added Reseller'
        WHEN 'BS' THEN 'Specialty Bike Shop'
        WHEN 'OS' THEN 'Warehouse'
    END,
    survey.numberemployees,
    survey.yearopened,
    survey.specialty,
    survey.squarefeet,
    survey.annualsales,
    survey.annualrevenue,
    survey.bankname,
    address.addressline1,
    address.addressline2
FROM source_sales.store AS store
LEFT JOIN staging.addresses AS address ON address.businessentityid = store.businessentityid AND address.addresstype = 'Main Office'
CROSS JOIN LATERAL xmltable(
    XMLNAMESPACES ('http://schemas.microsoft.com/sqlserver/2004/07/adventure-works/StoreSurvey' AS survey),
    '/survey:StoreSurvey' PASSING store.demographics
    COLUMNS
        businesstype text PATH 'survey:BusinessType',
        numberemployees integer PATH 'survey:NumberEmployees',
        yearopened smallint PATH 'survey:YearOpened',
        specialty text PATH 'survey:Specialty',
        squarefeet integer PATH 'survey:SquareFeet',
        annualsales numeric PATH 'survey:AnnualSales',
        annualrevenue numeric PATH 'survey:AnnualRevenue',
        bankname text PATH 'survey:BankName'
) AS survey
WHERE EXISTS (SELECT FROM source_sales.customer WHERE storeid = store.businessentityid);

INSERT INTO dimproductcategory
SELECT productcategoryid, name FROM source_production.productcategory;

INSERT INTO dimproductsubcategory
SELECT productsubcategoryid, name, productcategoryid FROM source_production.productsubcategory;

INSERT INTO dimproduct
SELECT
    product.productid,
    product.productnumber,
    product.productsubcategoryid,
    product.name,
    (
        SELECT min(description.description)
        FROM source_production.productmodelproductdescriptionculture AS culture
        JOIN source_production.productdescription AS description USING (productdescriptionid)
        WHERE culture.productmodelid = product.productmodelid AND trim(culture.cultureid) = 'en'
    ),
    model.name,
    product.color,
    product.size,
    trim(product.sizeunitmeasurecode),
    product.weight,
    trim(product.weightunitmeasurecode),
    trim(product.productline),
    trim(product.class),
    trim(product.style),
    product.standardcost,
    product.listprice,
    product.finishedgoodsflag,
    product.safetystocklevel,
    product.reorderpoint,
    product.daystomanufacture,
    product.sellstartdate::date,
    product.sellenddate::date,
    CASE WHEN product.sellenddate IS NULL THEN 'Current' END
FROM source_production.product AS product
LEFT JOIN source_production.productmodel AS model USING (productmodelid);

INSERT INTO dimpromotion
SELECT specialofferid, description, type, category, discountpct, startdate::date, enddate::date, minqty, maxqty
FROM source_sales.specialoffer;

INSERT INTO dimemployee
SELECT
    employee.businessentityid,
    NULL,
    employee.nationalidnumber,
    salesperson.territoryid,
    person.firstname,
    person.middlename,
    person.lastname,
    employee.jobtitle,
    (
        SELECT department.name
        FROM source_humanresources.employeedepartmenthistory AS history
        JOIN source_humanresources.department AS department USING (departmentid)
        WHERE history.businessentityid = employee.businessentityid AND history.enddate IS NULL
        ORDER BY history.startdate DESC
        LIMIT 1
    ),
    employee.loginid,
    (SELECT min(emailaddress) FROM source_person.emailaddress WHERE businessentityid = employee.businessentityid),
    (SELECT min(phonenumber) FROM source_person.personphone WHERE businessentityid = employee.businessentityid),
    employee.hiredate,
    employee.birthdate,
    employee.maritalstatus,
    employee.gender,
    employee.salariedflag,
    pay.payfrequency,
    pay.rate,
    employee.vacationhours,
    employee.sickleavehours,
    employee.currentflag,
    salesperson.businessentityid IS NOT NULL,
    CASE WHEN employee.currentflag THEN 'Current' END
FROM source_humanresources.employee AS employee
JOIN source_person.person AS person USING (businessentityid)
LEFT JOIN source_sales.salesperson AS salesperson USING (businessentityid)
LEFT JOIN LATERAL (
    SELECT rate, payfrequency
    FROM source_humanresources.employeepayhistory
    WHERE businessentityid = employee.businessentityid
    ORDER BY ratechangedate DESC
    LIMIT 1
) AS pay ON true;

UPDATE dimemployee AS employee
SET parentemployeekey = manager.businessentityid
FROM source_humanresources.employee AS self
JOIN source_humanresources.employee AS manager
    ON manager.organizationnode = regexp_replace(self.organizationnode, '[0-9]+/$', '')
WHERE self.businessentityid = employee.employeekey AND self.organizationnode <> '/';

INSERT INTO dimsalesreason
SELECT salesreasonid, name, reasontype FROM source_sales.salesreason;

-- Sales facts

CREATE TABLE staging.saleslines AS
SELECT
    'SO' || header.salesorderid AS salesordernumber,
    row_number() OVER (PARTITION BY header.salesorderid ORDER BY detail.salesorderdetailid)::smallint AS salesorderlinenumber,
    header.salesorderid,
    header.onlineorderflag,
    header.customerid,
    customer.storeid,
    header.salespersonid,
    header.territoryid,
    header.revisionnumber,
    header.purchaseordernumber,
    header.orderdate,
    header.duedate,
    header.shipdate,
    header.subtotal,
    header.taxamt AS ordertaxamt,
    header.freight AS orderfreight,
    coalesce(rate.tocurrencycode, 'USD') AS currencycode,
    detail.productid,
    detail.specialofferid,
    detail.orderqty,
    detail.unitprice,
    detail.unitpricediscount,
    detail.carriertrackingnumber,
    round(detail.unitprice * (1 - detail.unitpricediscount) * detail.orderqty, 4) AS salesamount,
    coalesce(
        (
            SELECT cost.standardcost
            FROM source_production.productcosthistory AS cost
            WHERE cost.productid = detail.productid
                AND header.orderdate >= cost.startdate
                AND (cost.enddate IS NULL OR header.orderdate <= cost.enddate)
            ORDER BY cost.startdate DESC
            LIMIT 1
        ),
        product.standardcost
    ) AS productstandardcost
FROM source_sales.salesorderheader AS header
JOIN source_sales.salesorderdetail AS detail USING (salesorderid)
JOIN source_sales.customer AS customer USING (customerid)
JOIN source_production.product AS product ON product.productid = detail.productid
LEFT JOIN source_sales.currencyrate AS rate USING (currencyrateid);

CREATE TABLE staging.saleslinefacts AS
SELECT
    line.*,
    pg_temp.datekey(line.orderdate) AS orderdatekey,
    pg_temp.datekey(line.duedate) AS duedatekey,
    pg_temp.datekey(line.shipdate) AS shipdatekey,
    currency.currencykey,
    round(line.unitprice * line.orderqty, 4) AS extendedamount,
    round(line.unitprice * line.unitpricediscount * line.orderqty, 4) AS discountamount,
    round(line.productstandardcost * line.orderqty, 4) AS totalproductcost,
    CASE WHEN line.subtotal = 0 THEN 0 ELSE round(line.ordertaxamt * line.salesamount / line.subtotal, 4) END AS taxamt,
    CASE WHEN line.subtotal = 0 THEN 0 ELSE round(line.orderfreight * line.salesamount / line.subtotal, 4) END AS freight
FROM staging.saleslines AS line
JOIN dimcurrency AS currency ON currency.currencyalternatekey = line.currencycode;

INSERT INTO factinternetsales
SELECT
    salesordernumber, salesorderlinenumber, productid, orderdatekey, duedatekey, shipdatekey,
    customerid, specialofferid, currencykey, territoryid, revisionnumber, orderqty, unitprice,
    extendedamount, unitpricediscount, discountamount, productstandardcost, totalproductcost,
    salesamount, taxamt, freight, carriertrackingnumber, purchaseordernumber, orderdate, duedate, shipdate
FROM staging.saleslinefacts
WHERE onlineorderflag;

INSERT INTO factresellersales
SELECT
    salesordernumber, salesorderlinenumber, productid, orderdatekey, duedatekey, shipdatekey,
    storeid, salespersonid, specialofferid, currencykey, territoryid, revisionnumber, orderqty, unitprice,
    extendedamount, unitpricediscount, discountamount, productstandardcost, totalproductcost,
    salesamount, taxamt, freight, carriertrackingnumber, purchaseordernumber, orderdate, duedate, shipdate
FROM staging.saleslinefacts
WHERE NOT onlineorderflag;

INSERT INTO factinternetsalesreason
SELECT line.salesordernumber, line.salesorderlinenumber, reason.salesreasonid
FROM staging.saleslinefacts AS line
JOIN source_sales.salesorderheadersalesreason AS reason USING (salesorderid)
WHERE line.onlineorderflag;

INSERT INTO factsalesquota (employeekey, datekey, calendaryear, calendarquarter, salesamountquota, date)
SELECT
    businessentityid,
    pg_temp.datekey(quotadate),
    extract(year FROM quotadate),
    extract(quarter FROM quotadate),
    salesquota,
    quotadate
FROM source_sales.salespersonquotahistory;

INSERT INTO factcurrencyrate
SELECT currency.currencykey, pg_temp.datekey(rate.currencyratedate), rate.averagerate, rate.endofdayrate, rate.currencyratedate
FROM source_sales.currencyrate AS rate
JOIN dimcurrency AS currency ON currency.currencyalternatekey = rate.tocurrencycode;

-- Finance

CREATE TABLE staging.finance AS
SELECT
    finance.organizationkey,
    finance.departmentgroupkey,
    finance.scenariokey,
    finance.accountkey,
    finance.amount,
    finance.date + make_interval(days => timeline.microsoft_offset_days) AS date
FROM staging.factfinance AS finance
CROSS JOIN staging.timeline AS timeline
WHERE finance.date <> '2013-12-28';

-- Trade sales, standard cost of sales and units sold come from the sales
-- facts, so the ledger agrees with them: each month's orders per sales
-- territory, money in the organisation's currency at the order date's average
-- rate, booked to the Research and Development department group as in
-- Microsoft's data, on the month's latest posting date.
CREATE TABLE staging.territoryorganization AS
SELECT territory.salesterritorykey, organization.organizationkey
FROM dimsalesterritory AS territory
JOIN dimorganization AS organization ON organization.organizationname = CASE territory.salesterritoryregion
    WHEN 'Canada' THEN 'Canadian Division'
    WHEN 'France' THEN 'France'
    WHEN 'Germany' THEN 'Germany'
    WHEN 'Australia' THEN 'Australia'
    WHEN 'United Kingdom' THEN 'United Kingdom'
    ELSE territory.salesterritoryregion || ' Division'
END;

DO $$
BEGIN
    IF (SELECT count(*) FROM dimsalesterritory) <> (SELECT count(*) FROM staging.territoryorganization) THEN
        RAISE EXCEPTION 'Every sales territory needs an organisation';
    END IF;
END
$$;

CREATE TABLE staging.postingdate AS
SELECT date_trunc('month', date) AS month, max(date) AS date
FROM staging.finance
WHERE scenariokey = 1
GROUP BY 1;

DELETE FROM staging.finance
WHERE scenariokey = 1
    AND accountkey IN (SELECT accountkey FROM dimaccount WHERE accountdescription IN ('Trade Sales', 'Standard Cost of Sales', 'Units'));

INSERT INTO staging.finance
SELECT
    territoryorganization.organizationkey,
    (SELECT departmentgroupkey FROM dimdepartmentgroup WHERE departmentgroupname = 'Research and Development'),
    1,
    account.accountkey,
    sum(
        CASE account.accountdescription
            WHEN 'Trade Sales' THEN sales.salesamount * rate.averagerate
            WHEN 'Standard Cost of Sales' THEN sales.totalproductcost * rate.averagerate
            ELSE sales.orderquantity
        END
    ),
    posting.date
FROM (
    SELECT salesterritorykey, orderdate, salesamount, totalproductcost, orderquantity FROM factinternetsales
    UNION ALL
    SELECT salesterritorykey, orderdate, salesamount, totalproductcost, orderquantity FROM factresellersales
) AS sales
JOIN staging.territoryorganization USING (salesterritorykey)
JOIN dimorganization AS organization USING (organizationkey)
JOIN factcurrencyrate AS rate ON rate.currencykey = organization.currencykey AND rate.date = sales.orderdate::date
JOIN staging.postingdate AS posting ON posting.month = date_trunc('month', sales.orderdate)
CROSS JOIN dimaccount AS account
WHERE account.accountdescription IN ('Trade Sales', 'Standard Cost of Sales', 'Units')
GROUP BY territoryorganization.organizationkey, account.accountkey, posting.date;

CREATE FUNCTION pg_temp.budget_factor(
    organizationkey integer, departmentgroupkey integer, accountkey integer, budget_date timestamp
) RETURNS double precision
LANGUAGE sql IMMUTABLE
RETURN (1 + 0.20 * (pg_temp.unit_hash(concat_ws('-', 'lean', departmentgroupkey)) - 0.5))
    * (1 + 0.10 * (pg_temp.unit_hash(concat_ws('-', 'budget', organizationkey, departmentgroupkey, accountkey, budget_date)) - 0.5));

INSERT INTO staging.finance
SELECT
    actual.organizationkey,
    actual.departmentgroupkey,
    2,
    actual.accountkey,
    actual.amount * pg_temp.budget_factor(actual.organizationkey, actual.departmentgroupkey, actual.accountkey, actual.date),
    actual.date
FROM staging.finance AS actual
WHERE actual.scenariokey = 1
    AND NOT EXISTS (
        SELECT FROM staging.finance AS budget
        WHERE budget.scenariokey = 2
            AND budget.organizationkey = actual.organizationkey
            AND budget.departmentgroupkey = actual.departmentgroupkey
            AND budget.accountkey = actual.accountkey
            AND date_trunc('month', budget.date) = date_trunc('month', actual.date)
    );

CREATE TABLE staging.latestactualmonth AS
SELECT date_trunc('month', max(date)) AS month FROM staging.finance WHERE scenariokey = 1;

INSERT INTO staging.finance
SELECT
    previous.organizationkey,
    previous.departmentgroupkey,
    2,
    previous.accountkey,
    previous.amount
        * (1.03 + 0.09 * pg_temp.unit_hash(concat_ws('-', 'growth', previous.organizationkey)))
        * pg_temp.budget_factor(previous.organizationkey, previous.departmentgroupkey, previous.accountkey, previous.date + interval '1 year'),
    previous.date + interval '1 year'
FROM staging.finance AS previous
CROSS JOIN staging.latestactualmonth AS latest
CROSS JOIN staging.timeline AS timeline
WHERE previous.scenariokey = 1
    AND date_trunc('month', previous.date + interval '1 year') > latest.month
    AND pg_temp.fiscal_year(previous.date + interval '1 year') <= timeline.current_fiscal_year;

CREATE TABLE staging.forecastratio AS
SELECT
    budget.organizationkey,
    budget.departmentgroupkey,
    least(1.2, greatest(0.8, coalesce(sum(actual.amount) / nullif(sum(budget.amount), 0), 1))) AS ratio
FROM staging.finance AS budget
CROSS JOIN staging.timeline AS timeline
JOIN staging.finance AS actual
    ON actual.scenariokey = 1
    AND actual.organizationkey = budget.organizationkey
    AND actual.departmentgroupkey = budget.departmentgroupkey
    AND actual.accountkey = budget.accountkey
    AND date_trunc('month', actual.date) = date_trunc('month', budget.date)
WHERE budget.scenariokey = 2 AND pg_temp.fiscal_year(budget.date) = timeline.current_fiscal_year
GROUP BY budget.organizationkey, budget.departmentgroupkey;

INSERT INTO staging.finance
SELECT
    budget.organizationkey,
    budget.departmentgroupkey,
    3,
    budget.accountkey,
    coalesce(
        actual.amount,
        budget.amount * coalesce(ratio.ratio, 1)
            * (1 + 0.04 * (pg_temp.unit_hash(concat_ws('-', 'forecast', budget.organizationkey, budget.departmentgroupkey, budget.accountkey, budget.date)) - 0.5))
    ),
    budget.date
FROM staging.finance AS budget
CROSS JOIN staging.timeline AS timeline
LEFT JOIN staging.finance AS actual
    ON actual.scenariokey = 1
    AND actual.organizationkey = budget.organizationkey
    AND actual.departmentgroupkey = budget.departmentgroupkey
    AND actual.accountkey = budget.accountkey
    AND date_trunc('month', actual.date) = date_trunc('month', budget.date)
LEFT JOIN staging.forecastratio AS ratio
    ON ratio.organizationkey = budget.organizationkey
    AND ratio.departmentgroupkey = budget.departmentgroupkey
WHERE budget.scenariokey = 2 AND pg_temp.fiscal_year(budget.date) = timeline.current_fiscal_year;

INSERT INTO factfinance (datekey, organizationkey, departmentgroupkey, scenariokey, accountkey, amount, date)
SELECT pg_temp.datekey(date), organizationkey, departmentgroupkey, scenariokey, accountkey, round(amount::numeric, 2), date
FROM staging.finance
ORDER BY date, scenariokey, organizationkey, departmentgroupkey, accountkey;

-- Call centre and surveys

CREATE TABLE staging.callcenterscale AS
WITH last_order AS (
    SELECT max(orderdate)::date AS date FROM source_sales.salesorderheader
),
online_orders AS (
    SELECT count(*)::double precision / 90 AS per_day
    FROM source_sales.salesorderheader, last_order
    WHERE onlineorderflag AND orderdate::date > last_order.date - 90
)
SELECT
    last_order.date AS last_order,
    0.2 * online_orders.per_day / (SELECT avg(orders) FROM staging.factcallcenter) AS factor
FROM last_order, online_orders;

INSERT INTO factcallcenter (
    datekey, wagetype, shift, leveloneoperators, leveltwooperators, totaloperators, calls,
    automaticresponses, orders, issuesraised, averagetimeperissue, servicegrade, date
)
SELECT
    pg_temp.datekey(moved.date),
    callcenter.wagetype, callcenter.shift, callcenter.leveloneoperators, callcenter.leveltwooperators,
    callcenter.totaloperators, callcenter.calls, callcenter.automaticresponses,
    round(callcenter.orders * scale.factor)::integer,
    callcenter.issuesraised, callcenter.averagetimeperissue, callcenter.servicegrade,
    moved.date
FROM staging.factcallcenter AS callcenter
CROSS JOIN staging.callcenterscale AS scale
CROSS JOIN LATERAL (
    SELECT callcenter.date + make_interval(days => floor(
        (scale.last_order - (SELECT max(date) FROM staging.factcallcenter)::date + 1) / 7.0
    )::integer * 7 - 1) AS date
) AS moved
ORDER BY callcenter.factcallcenterid;

INSERT INTO factsurveyresponse (
    datekey, customerkey, productcategorykey, englishproductcategoryname,
    productsubcategorykey, englishproductsubcategoryname, date
)
SELECT
    pg_temp.datekey(purchase.date),
    survey.customerkey, category.productcategorykey, category.englishproductcategoryname,
    subcategory.productsubcategorykey, subcategory.englishproductsubcategoryname,
    purchase.date
FROM staging.factsurveyresponse AS survey
CROSS JOIN LATERAL (
    SELECT
        product.productsubcategorykey,
        sale.orderdate + make_interval(days => 1 + floor(14 * pg_temp.unit_hash(concat_ws('-', 'survey-day', survey.surveyresponsekey)))::integer) AS date
    FROM factinternetsales AS sale
    JOIN dimproduct AS product USING (productkey)
    WHERE sale.customerkey = survey.customerkey AND product.productsubcategorykey IS NOT NULL
    ORDER BY pg_temp.unit_hash(concat_ws('-', 'survey', survey.surveyresponsekey, sale.salesordernumber, sale.salesorderlinenumber))
    LIMIT 1
) AS purchase
JOIN dimproductsubcategory AS subcategory ON subcategory.productsubcategorykey = purchase.productsubcategorykey
JOIN dimproductcategory AS category ON category.productcategorykey = subcategory.productcategorykey
ORDER BY survey.surveyresponsekey;

-- Operations

INSERT INTO dimvendor
SELECT businessentityid, name, creditrating, preferredvendorstatus, activeflag FROM source_purchasing.vendor;

INSERT INTO factworkorder
SELECT
    workorderid, productid, pg_temp.datekey(enddate), orderqty, scrappedqty, reason.name,
    workorderid IN (SELECT workorderid FROM source_production.workorderrouting),
    startdate, duedate, enddate
FROM source_production.workorder
LEFT JOIN source_production.scrapreason AS reason USING (scrapreasonid);

INSERT INTO factpurchaseorder
SELECT
    purchaseorderid, purchaseorderdetailid, header.vendorid, line.productid, pg_temp.datekey(header.orderdate),
    line.orderqty, line.unitprice, line.orderqty * line.unitprice, line.receivedqty, line.rejectedqty,
    header.orderdate, line.duedate
FROM source_purchasing.purchaseorderdetail AS line
JOIN source_purchasing.purchaseorderheader AS header USING (purchaseorderid);

INSERT INTO factproductinventory
SELECT productkey, pg_temp.datekey(current_date), stock.units, stock.units * standardcost, current_date
FROM (SELECT productid AS productkey, sum(quantity) AS units FROM source_production.productinventory GROUP BY productid) AS stock
JOIN dimproduct USING (productkey);

-- Clean up

DROP SCHEMA staging CASCADE;
DROP SCHEMA source_person, source_humanresources, source_production, source_purchasing, source_sales CASCADE;
DROP SERVER operational CASCADE;
DROP EXTENSION postgres_fdw;
DROP DOMAIN public."OrderNumber", public."AccountNumber", public."Flag", public."NameStyle", public."Name", public."Phone";

ANALYZE;
