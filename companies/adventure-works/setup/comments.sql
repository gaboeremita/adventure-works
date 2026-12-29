-- Describes the operational database for anyone querying it, people and
-- agents alike. Microsoft's own descriptions, which the PostgreSQL port loads,
-- stay in place; these add the database guide, fill the gaps, and correct the
-- descriptions that no longer fit this copy of the data.

\set ON_ERROR_STOP on

DO $$
BEGIN
    EXECUTE format('COMMENT ON DATABASE %I IS %L', current_database(), $guide$
Operational database of Adventure Works Cycles, a bicycle manufacturer that sells online to individual customers and through resellers (bike shops) in North America, Europe and Australia.

What it is for: live records, up to the minute. Use it for specific records (one order, one customer, one employee), current status (stock, purchase orders, who reports to whom) and for every change: it is the only database that can be written to.

For totals, trends, comparisons, budgets and forecasts, use the warehouse database instead. Its sales come from this database and agree with it, but it is rebuilt from this database every night at 02:00 (UTC), so changes made here since then only appear in this database.

Things to know:
- All money amounts on orders are in US dollars. currencyrateid on an order records the rate to the currency of the country it ships to; orders shipped within the United States have none.
- An order with onlineorderflag true was placed online by an individual customer; false means a reseller order taken by a salesperson.
- An order's territoryid is the customer's territory. It can differ from the territory the salesperson was assigned to at the time.
- The fiscal year runs from July to June and is named after the year it ends: July 2026 to June 2027 is fiscal year 2027.
- Online orders end on 25 October 2026 and reseller orders on 21 October 2026. Purchasing and stock movements continue to early December 2026. There are no orders after those dates: October 2026 is a partial month, and November and December 2026 have none. Say so whenever a question covers those months.
- Reseller orders arrive in one or two batches a month, each on a single day, so monthly reseller totals swing a lot. Judge trends on quarters or three-month totals.

Areas: the data sits in five schemas, one per area. Each schema's description is that area's overview: its tables, how they join, the views that already join them, and its traps. Read it before choosing tables.
- sales: orders and order lines, customers, stores (resellers), salespeople, territories, quotas, special offers, payment cards, exchange rates and tax rates.
- person: every person (employees, customers, store and vendor contacts), their email addresses and phones, and the addresses of people, stores and vendors.
- humanresources: employees, the reporting line, departments, shifts, pay history and job candidates.
- production: products and their categories, prices and costs over time, stock on hand and stock movements, work orders and bills of materials.
- purchasing: vendors, which products they supply, and purchase orders.

How the areas connect:
- Every person, store and vendor has a businessentityid. A person's name and details are in person.person under that id, and so are an employee's (humanresources.employee) and a salesperson's (sales.salesperson): all three share the same id.
- Orders (sales.salesorderheader) reach their customer through customerid. A customer without a storeid is an individual whose details are in person.person at customer.personid. A customer with a storeid is a reseller (sales.store); its personid is the store's contact person.
- Order lines, purchase order lines, work orders and stock movements reach products through productid (production.product).
- Orders point to their addresses directly (billtoaddressid, shiptoaddressid, to person.address). Anyone else's address goes through person.businessentityaddress on businessentityid.
- Stock movements (production.transactionhistory and its archive) point to sales orders, purchase orders and work orders through referenceorderid, by transactiontype S, P or W.
- Territories (sales.salesterritory) appear on orders, customers, salespeople and every state or province (person.stateprovince.territoryid).
- Purchase orders name the employee who placed them (employeeid), and product documents name their owner (production.document.owner), both as businessentityid.
$guide$);
END;
$$;

-- Columns every table shares.
DO $$
DECLARE
    target record;
BEGIN
    FOR target IN
        SELECT columns.table_schema, columns.table_name, columns.column_name
        FROM information_schema.columns
        JOIN information_schema.tables USING (table_schema, table_name)
        WHERE tables.table_type = 'BASE TABLE'
            AND columns.table_schema IN ('person', 'humanresources', 'production', 'purchasing', 'sales')
            AND columns.column_name IN ('rowguid', 'modifieddate')
    LOOP
        EXECUTE format(
            'COMMENT ON COLUMN %I.%I.%I IS %L',
            target.table_schema, target.table_name, target.column_name,
            CASE target.column_name
                WHEN 'rowguid' THEN 'Unique identifier of the row, used for replication. Not meaningful for analysis.'
                ELSE 'When the row was last changed. Not a business date.'
            END
        );
    END LOOP;
END;
$$;

-- Area overviews: one per schema, read before choosing tables.

COMMENT ON SCHEMA sales IS $overview$
Sales: everything from a customer's order to a salesperson's quota.

Channels and prices
- The company sells through two channels at different prices. Online orders (onlineorderflag true) are sold to individual customers at the product's list price. Reseller orders (onlineorderflag false) are sold to bike shops at wholesale prices, on average a little under 60% of list price.
- A reseller unitprice far below listprice is normal, not an error. Split by onlineorderflag before comparing prices, discounts or margins, and never average the two channels together.

Orders
- salesorderheader: one row per order, with its dates, customer, salesperson (reseller orders only), territory, addresses, payment card, exchange rate and totals (subtotal, taxamt, freight, totaldue). onlineorderflag separates online orders from reseller orders.
- salesorderdetail: one row per product on an order, joined on salesorderid. There is no stored line total: a line's amount is unitprice * (1 - unitpricediscount) * orderqty, and the lines of an order add up to its subtotal.
- specialoffer and specialofferproduct: discounts. Each order line names the offer it used (specialofferid; 1 is No Discount).
- salesorderheadersalesreason and salesreason: why online customers bought. Online orders only.
- shoppingcartitem: items in online carts that have not been ordered.

Customers
- customer: who buys. Without a storeid: an individual online customer, whose name is in person.person at personid. With a storeid: a reseller (store), whose personid is the store's contact person.
- store: resellers, with their salesperson (the one who took their latest order) and their survey details (annual sales, business type, size) in demographics.
- creditcard and personcreditcard: payment cards and the people they belong to.

Salespeople and territories
- salesperson: one row per salesperson, with their current territory (empty for the three regional sales managers, who cover several), yearly quota and this year's and last year's sales. Their name is in person.person and their job title in humanresources.employee, both on businessentityid.
- salesterritory: ten territories, in the groups North America, Europe and Pacific; countryregioncode is the country.
- salesterritoryhistory: which territories each salesperson covered and when; an empty enddate is a current assignment.
- salespersonquotahistory: quarterly quotas; quotadate is the first day of the quarter.

Money
- currency, currencyrate and countryregioncurrency: daily exchange rates from US dollars. salestaxrate: tax rates per state or province.

Common joins
- Customer name on an order: salesorderheader.customerid -> customer, then person.person on personid for an individual, or store on storeid for a reseller.
- Salesperson name on an order: salesorderheader.salespersonid = person.person.businessentityid.
- Sales by product category: salesorderdetail.productid -> production.product -> production.productsubcategory -> production.productcategory.
- Sales by territory or country: salesorderheader.territoryid -> salesterritory.
- Quota against sales: for each salespersonquotahistory row, add the subtotals of that salesperson's orders dated in the three months from quotadate.

Views that already join
- vsalesperson: salespeople with name, territory, quota and sales totals.
- vsalespersonsalesbyfiscalyearsdata: sales per salesperson per fiscal year.
- vindividualcustomer and vpersondemographics: online customers with contact details and survey answers.
- vstorewithaddresses, vstorewithcontacts and vstorewithdemographics: resellers with addresses, contact people and survey details.

Traps
- All amounts on orders are in US dollars.
- An order's territory is the customer's territory, which can differ from the salesperson's.
- On a reseller's order, customer.personid is the store's contact person, not a separate buyer.
$overview$;

COMMENT ON SCHEMA person IS $overview$
Person: people, and the addresses of people, stores and vendors.

Tables
- businessentity: one id for every person, store and vendor. Every other table here hangs off businessentityid.
- person: one row per person. persontype says who they are: EM employee, SP salesperson, IN individual customer, SC store contact, VC vendor contact, GC general contact. demographics holds an individual customer's survey answers.
- emailaddress, personphone (with phonenumbertype) and password: a person's email addresses, phone numbers and login hash, on businessentityid.
- businessentitycontact (with contacttype): which people are contacts of which store or vendor. businessentityid is the store or vendor, personid the person.
- address, businessentityaddress (with addresstype): addresses. businessentityaddress links a person, store or vendor to their addresses, typed Home, Main Office or Shipping.
- stateprovince and countryregion: places. stateprovince.territoryid is the sales territory a state or province belongs to.

Common joins
- A person's email address: person -> emailaddress on businessentityid.
- A store's or vendor's contacts: businessentitycontact.businessentityid = the store's or vendor's businessentityid, then person on personid.
- Anyone's address: businessentityaddress on businessentityid -> address -> stateprovince -> countryregion.

Views that already join
- vadditionalcontactinfo: extra contact details such as mobile numbers.
- vstateprovincecountryregion (materialised): states and provinces with their country and territory.

Traps
- Employees and salespeople have adventure-works.com email addresses. Everyone else's addresses are on reserved example domains (example.com and names under .example) that reach no mailbox.
$overview$;

COMMENT ON SCHEMA humanresources IS $overview$
Human resources: employees, who they report to, where they work and what they are paid.

Tables
- employee: one row per employee, on businessentityid; their name is in person.person. Job title, hire and birth dates, salaried or hourly. organizationnode is the reporting line as a path: '/' is the Chief Executive Officer, '/1/' reports to '/', '/1/1/' reports to '/1/'.
- department: departments, each in a groupname.
- employeedepartmenthistory (with shift): which department and shift each employee worked in, and when; an empty enddate is the current one.
- employeepayhistory: pay rates over time; the row with the latest ratechangedate is the current rate.
- jobcandidate: applicants and their résumés (XML); businessentityid is set for those who were hired.

Common joins
- An employee's manager: the employee whose organizationnode is the employee's with its last step removed, regexp_replace(organizationnode, '[^/]+/$', '').
- Everyone under a manager: organizationnode LIKE the manager's organizationnode || '%', leaving out the manager.
- Current department: employeedepartmenthistory with an empty enddate -> department.
- Current pay: employeepayhistory with the latest ratechangedate per employee.
- Salespeople are employees: sales.salesperson.businessentityid = employee.businessentityid.

Views that already join
- vemployee: employees with name, job title, contact details and address.
- vemployeedepartment and vemployeedepartmenthistory: current and past departments.
- vjobcandidate, vjobcandidateeducation and vjobcandidateemployment: candidates with their résumé details.

Traps
- For the number of employees, count this table. The warehouse's finance Headcount account comes from Microsoft's sample and does not match it.
$overview$;

COMMENT ON SCHEMA production IS $overview$
Production: products, what they cost and sell for, what is in stock, and how they are made.

Products
- product: every product, from bikes, clothing and accessories to the parts used to build them. Each size and colour is a separate product: Mountain-200 Black, 38 and Mountain-200 Silver, 42 are two products of one model. Count or group by productmodelid when the question is about models. finishedgoodsflag true means it is sold; makeflag true means it is made in-house, false that it is bought. listprice and standardcost are current; sellstartdate and sellenddate say when it is on sale.
- productsubcategory and productcategory: the categories Bikes, Components, Clothing and Accessories. Parts that are never sold have no subcategory.
- productlistpricehistory and productcosthistory: list price and standard cost over time; an empty enddate is the current one.
- productmodel, productdescription, productmodelproductdescriptionculture and culture: models and their descriptions in several languages.
- productreview, productphoto with productproductphoto, document with productdocument, illustration with productmodelillustration, unitmeasure: reviews, photos, manuals, assembly diagrams and units.

Stock
- productinventory (with location): quantity on hand per product and location.
- transactionhistory and transactionhistoryarchive: every stock movement. transactiontype S is a sale, P a purchase received, W a work order completed. The archive holds the older movements; combine both for the full history.

Manufacturing
- workorder: one row per manufacturing run: product, quantity, quantity scrapped (with scrapreason) and dates.
- workorderrouting: the operations of each work order, at which location (work centre).
- billofmaterials: what each assembly is made of. productassemblyid is made from componentid, perassemblyqty of it; an empty enddate is current.

Common joins
- A product's category: product -> productsubcategory -> productcategory.
- Price or cost on a date: the history row whose startdate is on or before the date and whose enddate is empty or on or after it.
- Stock on hand: sum productinventory.quantity per product.
- Units sold: sales.salesorderdetail by productid.

Views that already join
- vproductanddescription (materialised): products with model and description per language.
- vproductmodelcatalogdescription and vproductmodelinstructions: catalogue details and manufacturing steps per model.

Traps
- In stock movements, referenceorderlineid is the line's position within its order (1, 2, 3), not the order line's id. Match a sales order line on referenceorderid and productid.
- For stock on hand, use productinventory rather than adding up movements.
- Most parts that are never sold have a standardcost of 0: their cost isn't recorded. A stock value based on standardcost leaves them out, so say so and give their units.
- Some finished products, all of them frames, have no productinventory row, although many are still sold. Their stock is unknown, not zero. Start from product with a left join to productinventory to find them, and list them separately.
- productinventory still holds stock of products whose sellenddate has passed. Report that stock separately, and leave those products out of lists of what to reorder.
- Components, parts, and the tires and tubes listed under Accessories are mostly used to build bikes, not sold, so sales alone understate their demand. For demand or months of cover, add the units used in production to the units sold: workorder joined to billofmaterials on productassemblyid = workorder.productid with an empty enddate, summing orderqty * perassemblyqty per componentid.
- The units used in production are calculated from work orders and the bill of materials; no table records a part being used. Say the figure is calculated. For parts that are bought (makeflag false), purchase orders cover far less than the calculated use, so it can't be confirmed against what was received.
$overview$;

COMMENT ON SCHEMA purchasing IS $overview$
Purchasing: the vendors Adventure Works buys from and what it buys.

Tables
- vendor: suppliers, with credit rating, preferred status and whether they are active.
- productvendor: which vendor supplies which product, with their standard price, average lead time, order quantities and last receipt.
- purchaseorderheader: one row per purchase order: vendor, the employee who placed it (employeeid), shipping method, order and ship dates, totals and status (1 pending, 2 approved, 3 rejected, 4 complete).
- purchaseorderdetail: one row per product on a purchase order: quantities ordered, received and rejected, and unit price. There is no stored line total: a line's amount is orderqty * unitprice.
- shipmethod: shipping companies and their rates, also used by sales orders.

Common joins
- Who supplies a product: productvendor on productid -> vendor.
- Spend per vendor: purchaseorderheader subtotals by vendorid.
- Who placed a purchase order: purchaseorderheader.employeeid = person.person.businessentityid.
- Stock received for a purchase order line: production.transactionhistory with transactiontype P, referenceorderid = purchaseorderid and referenceorderlineid = the line's position in the order.

Views that already join
- vvendorwithaddresses and vvendorwithcontacts: vendors with their addresses and contact people.
$overview$;

COMMENT ON TABLE humanresources.jobcandidate IS 'Résumés submitted to Human Resources by job applicants.';

COMMENT ON COLUMN person.password.businessentityid IS 'Person the password belongs to. Foreign key to Person.BusinessEntityID.';

COMMENT ON COLUMN person.person.demographics IS 'Survey answers of individual customers, as IndividualSurvey XML: yearly income, education, occupation, children, cars, commute distance, home ownership, birthdate, date of first purchase, and TotalPurchaseYTD (order subtotals this calendar year, calculated at setup and not updated by later orders).';

-- Sales orders

COMMENT ON COLUMN sales.salesorderheader.onlineorderflag IS 'true = placed online by an individual customer. false = reseller order taken by a salesperson.';
COMMENT ON COLUMN sales.salesorderheader.territoryid IS 'The customer''s sales territory. It can differ from the territory the salesperson was assigned to at the time: sales representatives also serve stores in neighbouring territories. Foreign key to SalesTerritory.TerritoryID.';
COMMENT ON COLUMN sales.salesorderheader.salespersonid IS 'Salesperson who took the order; empty for online orders. Foreign key to SalesPerson.BusinessEntityID.';
COMMENT ON COLUMN sales.salesorderheader.currencyrateid IS 'Exchange rate from US dollars to the currency of the country the order ships to, on the order date; empty for orders shipped within the United States. Order amounts themselves are always in US dollars. Foreign key to CurrencyRate.CurrencyRateID.';
COMMENT ON COLUMN sales.salesorderheader.creditcardid IS 'Card the order was paid with. Reseller orders use a card of the store''s contact. Some online orders have none, and no other payment method is recorded.';
COMMENT ON COLUMN sales.salesorderheader.subtotal IS 'Order total before tax and freight, in US dollars: the sum of unitprice * (1 - unitpricediscount) * orderqty over the order''s lines.';
COMMENT ON COLUMN sales.salesorderheader.taxamt IS 'Tax amount, in US dollars.';
COMMENT ON COLUMN sales.salesorderheader.freight IS 'Shipping cost, in US dollars.';
COMMENT ON COLUMN sales.salesorderheader.totaldue IS 'Total due from the customer, in US dollars: subtotal + taxamt + freight.';
COMMENT ON COLUMN sales.salesorderdetail.unitprice IS 'Selling price of one unit, in US dollars, before the discount.';
COMMENT ON COLUMN sales.salesorderdetail.unitpricediscount IS 'Discount as a fraction of the unit price (0.02 = 2%). A line''s value is unitprice * (1 - unitpricediscount) * orderqty.';
COMMENT ON COLUMN sales.specialoffer.discountpct IS 'Discount as a fraction of the unit price (0.15 = 15%).';
COMMENT ON COLUMN sales.salestaxrate.taxrate IS 'Tax rate in percent (7.5 = 7.5%).';

-- Salespeople and territories

COMMENT ON TABLE sales.salesterritoryhistory IS 'Territories each salesperson was assigned to, and when. A salesperson can hold several assignments at once: the regional sales managers are assigned to every territory they sell in. An open assignment has no enddate.';
COMMENT ON COLUMN sales.salesterritoryhistory.enddate IS 'Date the assignment ended; empty while it is current.';
COMMENT ON COLUMN sales.salesperson.territoryid IS 'Territory the salesperson is currently assigned to; empty for the regional sales managers, who sell across their region. Foreign key to SalesTerritory.TerritoryID.';
COMMENT ON COLUMN sales.salesperson.salesquota IS 'Projected yearly sales, in US dollars: the sum of the salesperson''s latest four quarterly quotas in SalesPersonQuotaHistory.';
COMMENT ON COLUMN sales.salesperson.commissionpct IS 'Commission as a fraction of each sale (0.015 = 1.5%).';
COMMENT ON COLUMN sales.salesperson.salesytd IS 'Order subtotals taken this calendar year, in US dollars, calculated at setup. Not updated by later orders: sum the orders for a current figure.';
COMMENT ON COLUMN sales.salesperson.saleslastyear IS 'Order subtotals taken last calendar year, in US dollars, calculated at setup.';
COMMENT ON COLUMN sales.salesterritory.salesytd IS 'Sales in the territory this calendar year, in US dollars, calculated at setup. Not updated by later orders: sum the orders for a current figure.';
COMMENT ON COLUMN sales.salesterritory.saleslastyear IS 'Sales in the territory last calendar year, in US dollars, calculated at setup.';
COMMENT ON COLUMN sales.salesterritory.costytd IS 'Standard cost of the products sold in the territory this calendar year, in US dollars, calculated at setup.';
COMMENT ON COLUMN sales.salesterritory.costlastyear IS 'Standard cost of the products sold in the territory last calendar year, in US dollars, calculated at setup.';
COMMENT ON COLUMN sales.salespersonquotahistory.quotadate IS 'Start of the quarter the quota applies to.';

COMMENT ON TABLE sales.currencyrate IS 'Daily exchange rates from US dollars to other currencies. After 25 September 2026 each currency repeats its last known rate.';

-- Purchasing

COMMENT ON COLUMN purchasing.purchaseorderheader.subtotal IS 'Purchase order total before tax and freight: the sum of unitprice * orderqty over the order''s lines.';
COMMENT ON COLUMN purchasing.productvendor.minorderqty IS 'The minimum quantity that should be ordered.';
COMMENT ON COLUMN purchasing.productvendor.maxorderqty IS 'The maximum quantity that should be ordered.';
COMMENT ON COLUMN production.product.productline IS 'Riding style a product is meant for: R = road, M = mountain, T = touring, S = standard (general use). It is also set on frames, wheels, clothing and other parts, so it does not mean the product is a bike. To find bikes, filter to the Bikes category; a bike''s type is its subcategory: Road Bikes, Mountain Bikes or Touring Bikes.';
COMMENT ON COLUMN production.transactionhistory.referenceorderlineid IS 'Position of the line within the referenced order (1, 2, 3 and so on), not the order line''s id. Match a sales order line on referenceorderid and productid.';
COMMENT ON COLUMN production.transactionhistoryarchive.referenceorderlineid IS 'Position of the line within the referenced order (1, 2, 3 and so on), not the order line''s id. Match a sales order line on referenceorderid and productid.';

-- Views

COMMENT ON VIEW humanresources.vemployee IS 'Employees with their names, job titles, contact details and addresses.';
COMMENT ON VIEW humanresources.vemployeedepartment IS 'Employees with their current department, department group, and the date they joined it.';
COMMENT ON VIEW humanresources.vemployeedepartmenthistory IS 'Employees with every department and shift they have worked in, and when.';
COMMENT ON VIEW humanresources.vjobcandidate IS 'Job candidates with the details from their résumés.';
COMMENT ON VIEW humanresources.vjobcandidateemployment IS 'Previous jobs listed in each job candidate''s résumé.';
COMMENT ON VIEW humanresources.vjobcandidateeducation IS 'Education listed in each job candidate''s résumé.';
COMMENT ON VIEW person.vadditionalcontactinfo IS 'Extra contact details stored for people, such as mobile numbers and instant messaging.';
COMMENT ON MATERIALIZED VIEW person.vstateprovincecountryregion IS 'States and provinces with their country and sales territory.';
COMMENT ON MATERIALIZED VIEW production.vproductanddescription IS 'Products with their model and description, one row per product and language.';
COMMENT ON VIEW production.vproductmodelcatalogdescription IS 'Catalogue details of product models: summary, manufacturer, warranty, maintenance, materials and style.';
COMMENT ON VIEW production.vproductmodelinstructions IS 'Manufacturing instructions of product models, step by step per work centre.';
COMMENT ON VIEW purchasing.vvendorwithaddresses IS 'Vendors with their addresses.';
COMMENT ON VIEW purchasing.vvendorwithcontacts IS 'Vendors with their contact people.';
COMMENT ON VIEW sales.vindividualcustomer IS 'Individual (online) customers with their contact details and addresses.';
COMMENT ON VIEW sales.vpersondemographics IS 'Survey answers of individual customers, one column per answer.';
COMMENT ON VIEW sales.vsalesperson IS 'Salespeople with their contact details, territory, quota and sales totals.';
COMMENT ON VIEW sales.vsalespersonsalesbyfiscalyearsdata IS 'Order subtotals per salesperson and fiscal year (July to June, named after the year it ends). Territory is the salesperson''s current one; empty for the regional sales managers.';
COMMENT ON VIEW sales.vsalespersonsalesbyfiscalyears IS 'Order subtotals per salesperson, one column per fiscal year (July to June, named after the year it ends). The columns are the fiscal years with orders when the database was set up; for a later fiscal year, use vsalespersonsalesbyfiscalyearsdata.';
COMMENT ON VIEW sales.vstorewithdemographics IS 'Resellers (stores) with their survey details: annual sales and revenue, business type, specialty, size and year opened.';
COMMENT ON VIEW sales.vstorewithcontacts IS 'Resellers (stores) with their contact people.';
COMMENT ON VIEW sales.vstorewithaddresses IS 'Resellers (stores) with their addresses.';
