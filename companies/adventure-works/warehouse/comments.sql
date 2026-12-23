-- Describes the warehouse for anyone querying it, people and agents alike.

DO $$
BEGIN
    EXECUTE format('COMMENT ON DATABASE %I IS %L', current_database(), $guide$
Data warehouse of Adventure Works Cycles, a bicycle manufacturer that sells online to individual customers and through resellers (bike shops) in North America, Europe and Australia.

What it is for: history for analysis. Use it for totals, trends and comparisons over time: sales by period, territory, product or customer group; finance actuals against budget and forecast; quotas; work orders, purchases and stock; call centre and survey results. It is read-only.

For specific live records, current status and any change, use the operational database instead. This warehouse is rebuilt from it every night at 02:00 (UTC), so changes made there since then do not appear here yet.

How it is laid out: a star schema. Fact tables (fact...) hold one row per event with the numbers; dimension tables (dim...) describe the keys in them. Join facts to dimensions on their ...key columns. Every fact also has its date as a timestamp column, so dimdate is only needed for fiscal periods, week numbers and month names. Every table is in one area, public: to describe a table, give only its name, such as factinternetsales.

Things to know:
- Sales amounts are in US dollars. Finance amounts are in each organisation's own currency (dimorganization.currencykey), so convert before adding organisations with different currencies together.
- The fiscal year runs from July to June and is named after the year it ends: July 2026 to June 2027 is fiscal year 2027. dimdate has both calendar and fiscal periods.
- Online sales (factinternetsales) end on 25 October 2026, reseller sales (factresellersales) on 21 October 2026, and finance actuals with August 2026. Budgets and forecasts run to June 2027. There are no sales after those dates: October 2026 is a partial month, with very little online sales, and November and December 2026 have none. Say so whenever a question covers those months.
- Reseller orders arrive in one or two batches a month, each on a single day, so monthly reseller totals swing a lot. Judge trends on quarters or three-month totals.
- A sale's territory is the customer's territory. It can differ from the territory of the salesperson who took the order.
- Budgets after the first fiscal year, and all forecasts, are generated planning figures, not records of real decisions.

Map of the tables:
- Sales: factinternetsales (online orders; customerkey -> dimcustomer) and factresellersales (reseller orders; resellerkey -> dimreseller, employeekey -> dimemployee for the salesperson). Both have one row per order line and join dimproduct, dimpromotion, dimcurrency, dimsalesterritory, and dimdate through orderdatekey, duedatekey and shipdatekey. For total sales, add the two tables together.
- Products: dimproduct -> dimproductsubcategory -> dimproductcategory.
- Why online customers bought: factinternetsalesreason (with dimsalesreason), on salesordernumber and salesorderlinenumber.
- Quotas: factsalesquota, one row per salesperson (employeekey) and quarter. Compare with factresellersales for the same employeekey and quarter.
- Operations: factworkorder (what the company makes), factpurchaseorder (what it buys; vendorkey -> dimvendor) and factproductinventory (what it has in stock). They join dimproduct, and dimdate through enddatekey, orderdatekey and datekey. For the steps of a work order, the parts of a product and the stock by location, use production.workorderrouting, production.billofmaterials and production.productinventory in the operational database.
- Finance: factfinance with dimaccount (a tree of accounts), dimorganization (a tree of organisations, each with its currency), dimdepartmentgroup, dimscenario (Actual, Budget, Forecast) and dimdate. Organisations match sales territories by name: the five US divisions are the five US territories, Canadian Division is Canada, and France, Germany, Australia and United Kingdom are those countries.
- Customers, resellers and places: dimcustomer and dimreseller -> dimgeography -> dimsalesterritory.
- People: dimemployee, with parentemployeekey for the reporting line and salespersonflag for salespeople.
- Call centre: factcallcenter, one row per day and shift. It joins only dimdate.
- Surveys: factsurveyresponse, which product categories customers bought from; it joins dimcustomer, dimproductcategory, dimproductsubcategory and dimdate.
- Exchange rates: factcurrencyrate, daily per currency.

Unrelated tables: finance has no customers, products or salespeople, and the call centre has no link to orders or customers. Compare them with sales only by date, or by organisation and territory as above.

Matching rows in the operational database: customerkey = sales.customer.customerid, resellerkey = sales.store.businessentityid, employeekey = humanresources.employee.businessentityid, productkey = production.product.productid, vendorkey = purchasing.vendor.businessentityid, workorderkey = production.workorder.workorderid, purchaseorderkey = purchasing.purchaseorderheader.purchaseorderid, and salesordernumber = 'SO' followed by sales.salesorderheader.salesorderid. salesorderlinenumber is the line's position within its order.
$guide$);
END;
$$;

-- Dates

COMMENT ON TABLE dimdate IS 'One row per day, with calendar and fiscal periods. Fiscal years run from July to June and are named after the year they end.';
COMMENT ON COLUMN dimdate.datekey IS 'The date as a number, YYYYMMDD. Facts refer to it in their ...datekey columns.';
COMMENT ON COLUMN dimdate.fulldatealternatekey IS 'The date itself.';
COMMENT ON COLUMN dimdate.daynumberofweek IS 'Day of the week, 1 = Sunday to 7 = Saturday.';
COMMENT ON COLUMN dimdate.weeknumberofyear IS 'Week of the calendar year, starting at 1 on 1 January.';
COMMENT ON COLUMN dimdate.calendarsemester IS 'Half of the calendar year: 1 = January to June, 2 = July to December.';
COMMENT ON COLUMN dimdate.fiscalquarter IS 'Quarter of the fiscal year: 1 = July to September, 2 = October to December, 3 = January to March, 4 = April to June.';
COMMENT ON COLUMN dimdate.fiscalyear IS 'Fiscal year, named after the year it ends: July 2026 to June 2027 is 2027.';
COMMENT ON COLUMN dimdate.fiscalsemester IS 'Half of the fiscal year: 1 = July to December, 2 = January to June.';

-- Places and currencies

COMMENT ON TABLE dimcurrency IS 'Currencies, by ISO code.';
COMMENT ON COLUMN dimcurrency.currencyalternatekey IS 'ISO currency code, such as USD or EUR.';
COMMENT ON TABLE dimsalesterritory IS 'The ten sales territories: five US regions (Northwest, Northeast, Central, Southwest, Southeast), Canada, France, Germany, the United Kingdom and Australia.';
COMMENT ON COLUMN dimsalesterritory.salesterritoryalternatekey IS 'TerritoryID of the territory in the operational database.';
COMMENT ON COLUMN dimsalesterritory.salesterritoryregion IS 'Territory name: a US region or a country.';
COMMENT ON COLUMN dimsalesterritory.salesterritorygroup IS 'Continent group: North America, Europe or Pacific.';
COMMENT ON COLUMN dimgeography.countryregioncode IS 'ISO country code, such as US or DE.';
COMMENT ON TABLE dimgeography IS 'Cities and postal codes where customers and resellers are, with their sales territory.';
COMMENT ON TABLE factcurrencyrate IS 'Daily exchange rates from US dollars to each currency. After 25 September 2026 each currency repeats its last known rate.';
COMMENT ON COLUMN factcurrencyrate.averagerate IS 'Average rate of the day: units of the currency per US dollar.';
COMMENT ON COLUMN factcurrencyrate.endofdayrate IS 'Rate at the end of the day: units of the currency per US dollar.';

-- Customers and resellers

COMMENT ON TABLE dimcustomer IS 'Individual customers who buy online, with their survey answers.';
COMMENT ON COLUMN dimcustomer.customerkey IS 'CustomerID of the customer in the operational database.';
COMMENT ON COLUMN dimcustomer.customeralternatekey IS 'Customer account number, AW followed by the customer number.';
COMMENT ON COLUMN dimcustomer.maritalstatus IS 'M = married, S = single.';
COMMENT ON COLUMN dimcustomer.gender IS 'M = male, F = female.';
COMMENT ON COLUMN dimcustomer.yearlyincome IS 'Yearly income band in US dollars, such as 25001-50000 or greater than 100000.';
COMMENT ON COLUMN dimcustomer.totalchildren IS 'Number of children the customer has.';
COMMENT ON COLUMN dimcustomer.numberchildrenathome IS 'Number of children living at home.';
COMMENT ON COLUMN dimcustomer.englisheducation IS 'Highest education level.';
COMMENT ON COLUMN dimcustomer.englishoccupation IS 'Occupation group.';
COMMENT ON COLUMN dimcustomer.houseownerflag IS 'true if the customer owns their home.';
COMMENT ON COLUMN dimcustomer.commutedistance IS 'Distance to work band, such as 0-1 Miles or 10+ Miles.';
COMMENT ON COLUMN dimcustomer.datefirstpurchase IS 'Date of the customer''s first order.';
COMMENT ON TABLE dimreseller IS 'Resellers: the bike shops and other businesses that buy through salespeople.';
COMMENT ON COLUMN dimreseller.resellerkey IS 'BusinessEntityID of the store in the operational database.';
COMMENT ON COLUMN dimreseller.reselleralternatekey IS 'Account number of the reseller.';
COMMENT ON COLUMN dimreseller.businesstype IS 'Specialty Bike Shop, Value Added Reseller or Warehouse.';
COMMENT ON COLUMN dimreseller.specialty IS 'Kind of bikes the reseller focuses on: Mountain, Road or Touring.';
COMMENT ON COLUMN dimreseller.annualsales IS 'Reseller''s own yearly sales, in US dollars, from their survey; not sales to them.';
COMMENT ON COLUMN dimreseller.annualrevenue IS 'Reseller''s own yearly revenue, in US dollars, from their survey.';
COMMENT ON COLUMN dimreseller.yearopened IS 'Year the reseller''s business opened.';

-- Products and promotions

COMMENT ON TABLE dimproductcategory IS 'Product categories: Bikes, Components, Clothing and Accessories.';
COMMENT ON TABLE dimproductsubcategory IS 'Product subcategories, such as Mountain Bikes or Helmets, each in one category.';
COMMENT ON TABLE dimproduct IS 'Products, including parts used in manufacturing that are never sold (finishedgoodsflag false, no subcategory). Each size and colour is a separate product; modelname is the model they belong to, such as Mountain-200. Count or group by modelname when the question is about models.';
COMMENT ON COLUMN dimproduct.productkey IS 'ProductID of the product in the operational database.';
COMMENT ON COLUMN dimproduct.productalternatekey IS 'Product number, such as BK-M68B-42.';
COMMENT ON COLUMN dimproduct.englishdescription IS 'Product model description in English.';
COMMENT ON COLUMN dimproduct.productline IS 'Riding style a product is meant for: R = road, M = mountain, T = touring, S = standard (general use). It is also set on frames, wheels, clothing and other parts, so it does not mean the product is a bike. To find bikes, filter to the Bikes category; a bike''s type is its subcategory: Road Bikes, Mountain Bikes or Touring Bikes.';
COMMENT ON COLUMN dimproduct.class IS 'Quality level: H = high, M = medium, L = low.';
COMMENT ON COLUMN dimproduct.style IS 'W = women''s, M = men''s, U = universal.';
COMMENT ON COLUMN dimproduct.standardcost IS 'Current standard cost to make or buy one unit, in US dollars. It is 0 for 200 parts, whose cost is unknown. Sales facts carry the cost on the order date.';
COMMENT ON COLUMN dimproduct.listprice IS 'Current selling price of one unit, in US dollars.';
COMMENT ON COLUMN dimproduct.finishedgoodsflag IS 'true if the product is sold; false for parts used in manufacturing.';
COMMENT ON COLUMN dimproduct.safetystocklevel IS 'Minimum stock to keep.';
COMMENT ON COLUMN dimproduct.reorderpoint IS 'Stock level at which to reorder or start manufacturing.';
COMMENT ON COLUMN dimproduct.daystomanufacture IS 'Days needed to manufacture the product; 0 if it is bought.';
COMMENT ON COLUMN dimproduct.startdate IS 'Date the product went on sale.';
COMMENT ON COLUMN dimproduct.enddate IS 'Date the product stopped selling; empty while it is still sold.';
COMMENT ON COLUMN dimproduct.status IS 'Current while the product is sold; empty once it has stopped.';
COMMENT ON TABLE dimpromotion IS 'Special offers and discounts. Every sales line has one; No Discount is the offer of lines without a discount.';
COMMENT ON COLUMN dimpromotion.englishpromotiontype IS 'Kind of offer, such as Volume Discount, Seasonal Discount or Excess Inventory.';
COMMENT ON COLUMN dimpromotion.englishpromotioncategory IS 'Who the offer is for: Customer, Reseller or No Discount.';
COMMENT ON COLUMN dimpromotion.discountpct IS 'Discount as a fraction (0.02 = 2%).';
COMMENT ON COLUMN dimpromotion.minqty IS 'Minimum quantity on an order line for the offer to apply.';
COMMENT ON COLUMN dimpromotion.maxqty IS 'Maximum quantity on an order line for the offer to apply; empty means no maximum.';
COMMENT ON TABLE dimsalesreason IS 'Reasons online customers give for buying, such as Price, Review or On Promotion.';
COMMENT ON COLUMN dimsalesreason.salesreasonreasontype IS 'Group of the reason: Marketing, Promotion or Other.';

-- Employees

COMMENT ON TABLE dimemployee IS 'Employees with their manager, current department, pay and, for salespeople, territory.';
COMMENT ON COLUMN dimemployee.employeekey IS 'BusinessEntityID of the employee in the operational database.';
COMMENT ON COLUMN dimemployee.parentemployeekey IS 'The employee''s manager; empty only for the chief executive.';
COMMENT ON COLUMN dimemployee.employeenationalidalternatekey IS 'National ID number of the employee.';
COMMENT ON COLUMN dimemployee.salesterritorykey IS 'Territory the salesperson is currently assigned to; empty for other employees and for the regional sales managers.';
COMMENT ON COLUMN dimemployee.title IS 'Job title.';
COMMENT ON COLUMN dimemployee.maritalstatus IS 'M = married, S = single.';
COMMENT ON COLUMN dimemployee.gender IS 'M = male, F = female.';
COMMENT ON COLUMN dimemployee.departmentname IS 'Current department.';
COMMENT ON COLUMN dimemployee.salariedflag IS 'true if salaried; false if paid by the hour.';
COMMENT ON COLUMN dimemployee.payfrequency IS '1 = paid monthly, 2 = paid every two weeks.';
COMMENT ON COLUMN dimemployee.baserate IS 'Current pay rate per hour, in US dollars.';
COMMENT ON COLUMN dimemployee.currentflag IS 'true while the employee works at the company.';
COMMENT ON COLUMN dimemployee.salespersonflag IS 'true for salespeople.';
COMMENT ON COLUMN dimemployee.status IS 'Current while the employee works at the company.';

-- Sales

COMMENT ON TABLE factinternetsales IS 'Online sales to individual customers, one row per order line, always at the product''s list price. Compare prices and margins with factresellersales separately, never averaged together. Amounts are in US dollars. Ends on 25 October 2026, so October 2026 is a partial month.';
COMMENT ON TABLE factresellersales IS 'Sales to resellers taken by salespeople, one row per order line, at wholesale prices: on average a little under 60% of list price, which is normal. Compare prices and margins with factinternetsales separately, never averaged together. Orders arrive in one or two batches a month, so monthly totals swing; judge trends on quarters. Amounts are in US dollars. Ends on 21 October 2026, so October 2026 is a partial month.';

DO $$
DECLARE
    sales_table text;
BEGIN
    FOREACH sales_table IN ARRAY ARRAY['factinternetsales', 'factresellersales'] LOOP
        EXECUTE format($comments$
            COMMENT ON COLUMN %1$I.salesordernumber IS 'Order number, SO followed by SalesOrderID in the operational database.';
            COMMENT ON COLUMN %1$I.salesorderlinenumber IS 'Line number within the order, starting at 1.';
            COMMENT ON COLUMN %1$I.currencykey IS 'Currency of the country the order ships to; USD for the United States. The amounts are in US dollars regardless.';
            COMMENT ON COLUMN %1$I.salesterritorykey IS 'The customer''s sales territory.';
            COMMENT ON COLUMN %1$I.revisionnumber IS 'Number of times the order was changed.';
            COMMENT ON COLUMN %1$I.unitprice IS 'Selling price of one unit before the discount.';
            COMMENT ON COLUMN %1$I.extendedamount IS 'unitprice * orderquantity, before the discount.';
            COMMENT ON COLUMN %1$I.unitpricediscountpct IS 'Discount as a fraction (0.02 = 2%%).';
            COMMENT ON COLUMN %1$I.discountamount IS 'Discount on the line: extendedamount - salesamount.';
            COMMENT ON COLUMN %1$I.productstandardcost IS 'Standard cost of one unit on the order date.';
            COMMENT ON COLUMN %1$I.totalproductcost IS 'Standard cost of the line: productstandardcost * orderquantity. salesamount - totalproductcost is the line''s gross margin.';
            COMMENT ON COLUMN %1$I.salesamount IS 'Line revenue after the discount. Sum this for sales.';
            COMMENT ON COLUMN %1$I.taxamt IS 'The order''s tax, shared across its lines in proportion to their salesamount.';
            COMMENT ON COLUMN %1$I.freight IS 'The order''s shipping cost, shared across its lines in proportion to their salesamount.';
            COMMENT ON COLUMN %1$I.customerponumber IS 'Customer''s own purchase order number.';
            COMMENT ON COLUMN %1$I.orderdate IS 'Date the order was placed.';
            COMMENT ON COLUMN %1$I.duedate IS 'Date the order is due to the customer.';
            COMMENT ON COLUMN %1$I.shipdate IS 'Date the order was shipped.';
        $comments$, sales_table);
    END LOOP;
END;
$$;

COMMENT ON COLUMN factresellersales.employeekey IS 'Salesperson who took the order. Their assigned territory can differ from the order''s territory.';
COMMENT ON TABLE factinternetsalesreason IS 'Reasons online customers gave for buying, per order line; a line can have several.';
COMMENT ON TABLE factsalesquota IS 'Quarterly sales quotas per salesperson, in US dollars, compared against factresellersales. Runs to the quarter starting 1 July 2026.';
COMMENT ON COLUMN factsalesquota.date IS 'Start of the quarter the quota applies to.';
COMMENT ON COLUMN factsalesquota.calendaryear IS 'Calendar year of the quarter''s start.';
COMMENT ON COLUMN factsalesquota.calendarquarter IS 'Calendar quarter of the quarter''s start.';
COMMENT ON COLUMN factsalesquota.salesamountquota IS 'Sales the salesperson is expected to make in the quarter.';

-- Finance

COMMENT ON TABLE factfinance IS 'The general ledger: one amount per organisation, department group, scenario, account and month. Amounts are in the organisation''s own currency. Actuals run to August 2026; budgets and forecasts to June 2027. Trade sales, standard cost of sales and units actuals are monthly totals of the sales facts. For the number of employees, use dimemployee: the Headcount account comes from Microsoft''s sample and does not match it.';
COMMENT ON COLUMN factfinance.scenariokey IS 'Actual, Budget or Forecast (dimscenario). Never add amounts across scenarios.';
COMMENT ON COLUMN factfinance.amount IS 'Amount in the organisation''s currency; for accounts with valuetype Units, a count. Revenue and expense accounts add up over months. Balance sheet accounts (Assets, Liabilities) and Balances accounts (Headcount, Square Footage) are levels: use the latest month rather than adding months.';
COMMENT ON COLUMN factfinance.date IS 'Posting date of the month''s figures.';
COMMENT ON TABLE dimscenario IS 'Actual = recorded figures. Budget = the plan for the fiscal year. Forecast = the expected outcome of the current fiscal year: actuals for closed months, adjusted budget for the rest. Budgets after the first fiscal year and all forecasts are generated.';
COMMENT ON TABLE dimaccount IS 'Chart of accounts, as a tree. Amounts are only posted to leaf accounts; parent accounts are totals of their children.';
COMMENT ON COLUMN dimaccount.parentaccountkey IS 'Account this one rolls up into.';
COMMENT ON COLUMN dimaccount.accountcodealternatekey IS 'Account number in the chart of accounts.';
COMMENT ON COLUMN dimaccount.parentaccountcodealternatekey IS 'Account number of the parent account.';
COMMENT ON COLUMN dimaccount.accounttype IS 'Revenue, Expenditures, Assets, Liabilities, Balances, Flow or Statistical.';
COMMENT ON COLUMN dimaccount.operator IS 'How the account counts towards its parent: + adds, - subtracts (for example costs under a margin), ~ does not roll up.';
COMMENT ON COLUMN dimaccount.custommembers IS 'Formula for calculated accounts, in Microsoft''s cube syntax; such accounts have no posted amounts.';
COMMENT ON COLUMN dimaccount.valuetype IS 'Currency for money amounts; Units for counts such as Headcount, Units sold and Square Footage.';
COMMENT ON COLUMN dimaccount.custommemberoptions IS 'Display options of calculated accounts in Microsoft''s cube; not needed for queries.';
COMMENT ON TABLE dimorganization IS 'The company''s organisations as a tree: the company, its operations by continent, and the divisions and countries that post finance figures.';
COMMENT ON COLUMN dimorganization.percentageofownership IS 'Share of the organisation the company owns, as a fraction (1 = fully owned).';
COMMENT ON COLUMN dimorganization.currencykey IS 'Currency the organisation''s finance amounts are in.';
COMMENT ON TABLE dimdepartmentgroup IS 'Department groups that finance amounts are booked to. Trade sales and cost of sales are booked to Research and Development.';

-- Operations

COMMENT ON TABLE dimvendor IS 'Companies that parts, accessories and clothing are bought from.';
COMMENT ON COLUMN dimvendor.vendorkey IS 'BusinessEntityID of the vendor in the operational database.';
COMMENT ON COLUMN dimvendor.creditrating IS '1 = superior, 2 = excellent, 3 = above average, 4 = average, 5 = below average.';
COMMENT ON COLUMN dimvendor.preferredvendorstatus IS 'true if the company prefers it over other vendors of the same product.';
COMMENT ON COLUMN dimvendor.activeflag IS 'true while the company buys from it.';
COMMENT ON TABLE factworkorder IS 'Work orders to make a product, one row each. No work order starts after 27 September 2026, so October 2026 has only the last ones to end: do not compare it with other months.';
COMMENT ON COLUMN factworkorder.workorderkey IS 'WorkOrderID in the operational database.';
COMMENT ON COLUMN factworkorder.enddatekey IS 'Day the work order ended.';
COMMENT ON COLUMN factworkorder.orderquantity IS 'Units to make.';
COMMENT ON COLUMN factworkorder.scrappedquantity IS 'Units that failed inspection and were scrapped.';
COMMENT ON COLUMN factworkorder.scrapreason IS 'Why units were scrapped; empty when none were.';
COMMENT ON COLUMN factworkorder.hasrecordedsteps IS 'true if the operational database records the production steps of the work order, with their planned and actual dates.';
COMMENT ON COLUMN factworkorder.startdate IS 'Day the work started.';
COMMENT ON COLUMN factworkorder.duedate IS 'Day it had to end.';
COMMENT ON COLUMN factworkorder.enddate IS 'Day it ended; empty while it is open.';
COMMENT ON TABLE factpurchaseorder IS 'Purchases from vendors, one row per order line. Amounts are in US dollars, without tax and shipping. It does not record the day a delivery arrived.';
COMMENT ON COLUMN factpurchaseorder.purchaseorderkey IS 'PurchaseOrderID in the operational database. An order has one row per product.';
COMMENT ON COLUMN factpurchaseorder.purchaseorderlinekey IS 'PurchaseOrderDetailID in the operational database.';
COMMENT ON COLUMN factpurchaseorder.unitprice IS 'Price of one unit.';
COMMENT ON COLUMN factpurchaseorder.purchaseamount IS 'unitprice * orderquantity.';
COMMENT ON COLUMN factpurchaseorder.receivedquantity IS 'Units received.';
COMMENT ON COLUMN factpurchaseorder.rejectedquantity IS 'Units received that failed inspection.';
COMMENT ON COLUMN factpurchaseorder.orderdate IS 'Day of the order.';
COMMENT ON COLUMN factpurchaseorder.duedate IS 'Day the delivery was expected.';
COMMENT ON TABLE factproductinventory IS 'Units of each product in stock on the day the warehouse was loaded, in all locations together. There is no earlier stock. A product without a row has no stock record, so its stock is unknown.';
COMMENT ON COLUMN factproductinventory.unitsinstock IS 'Units in stock.';
COMMENT ON COLUMN factproductinventory.stockvalue IS 'unitsinstock * the current standard cost, in US dollars. It is 0 for the parts without a standard cost, which are all the bought ones and some of the made ones: their value is unknown.';
COMMENT ON COLUMN factproductinventory.date IS 'Day the warehouse was loaded.';

-- Call centre and surveys

COMMENT ON TABLE factcallcenter IS 'Call centre statistics, one row per shift per day, for the month from 23 September to 22 October 2026.';
COMMENT ON COLUMN factcallcenter.wagetype IS 'weekday or holiday (weekends and public holidays).';
COMMENT ON COLUMN factcallcenter.shift IS 'AM, PM1, PM2 or midnight.';
COMMENT ON COLUMN factcallcenter.leveloneoperators IS 'Operators who take first-line calls.';
COMMENT ON COLUMN factcallcenter.leveltwooperators IS 'Operators who handle escalated issues.';
COMMENT ON COLUMN factcallcenter.automaticresponses IS 'Calls answered by an automatic response.';
COMMENT ON COLUMN factcallcenter.orders IS 'Orders taken by phone.';
COMMENT ON COLUMN factcallcenter.issuesraised IS 'Problems customers reported.';
COMMENT ON COLUMN factcallcenter.averagetimeperissue IS 'Average time to handle an issue, as recorded in Microsoft''s sample; the unit is not stated.';
COMMENT ON COLUMN factcallcenter.servicegrade IS 'Service level score from Microsoft''s sample, as a fraction between 0 and 1.';
COMMENT ON TABLE factsurveyresponse IS 'Online customers'' survey responses after buying, one row per response, naming the product subcategory the customer bought.';
