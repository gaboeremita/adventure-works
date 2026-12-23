-- Describes the warehouse for anyone querying it, people and agents alike.

DO $$
BEGIN
    EXECUTE format('COMMENT ON DATABASE %I IS %L', current_database(), $guide$
Data warehouse of Halden Skincare, a skin care company in London that sells online to individual customers and through retailers in the United Kingdom, Norway and Sweden.

What it is for: history for analysis. Use it for totals, trends and comparisons: sales by month, market, channel, product, customer or seller; finance actuals against budget and forecast; purchases; stock over time. It is read-only and rebuilt from the operational database every night at 02:00 (UTC). For the records behind a figure, such as price changes, empty jobs, late deliveries or single expenses, use the operational database.

How it is laid out: a star schema in one area, public. Fact tables (fact_...) hold the numbers and dimension tables (dim_...) describe their ..._key columns.

Things to know:
- The records end on 30 April 2026. Treat that day as today. Actual results run from January 2023 to April 2026, budgets from January 2024 to December 2026, and the forecast covers 2026: closed months as they happened, and the rest as the company expected in April.
- The financial year is the calendar year. Reports are in pounds.
- fact_sales has amounts in both the market's currency and pounds. fact_finance and fact_sales_budget are in the market's currency: convert them with fact_exchange_rate, multiplying by gbp_per_unit. It has no row for pounds, which are worth 1, nor for months after April 2026.
- Actual sales, returns and cost of goods in fact_finance are the totals of fact_sales, so they agree.
- Head office has expenses and no sales. The London office and warehouse are in Head office, so the United Kingdom has no premises of its own.

Map of the tables:
- Sales: fact_sales, one row per order line, with dim_date, dim_market, dim_product, dim_customer (retailers and online customers) and dim_employee (the seller of retail orders).
- Planned sales by product: fact_sales_budget, one row per month, market, channel and product.
- Finance: fact_finance with dim_account, a tree of accounts. It also has units sold and employees, actual and budgeted.
- Stock: fact_stock, one row per month and product.
- Purchases: fact_purchase, one row per order to a manufacturer, with dim_supplier and dim_product.
- Exchange rates: fact_exchange_rate.
$guide$);
END;
$$;

COMMENT ON SCHEMA public IS 'The whole warehouse: every fact and dimension table.';

COMMENT ON TABLE dim_date IS 'One row per day from 2023 to 2026.';
COMMENT ON COLUMN dim_date.date IS 'The day.';
COMMENT ON COLUMN dim_date.day_name IS 'Day of the week.';
COMMENT ON COLUMN dim_date.month IS 'First day of its month.';
COMMENT ON COLUMN dim_date.month_name IS 'Name of the month.';
COMMENT ON COLUMN dim_date.month_number IS '1 to 12.';
COMMENT ON COLUMN dim_date.quarter IS '1 to 4.';
COMMENT ON COLUMN dim_date.year IS 'Calendar year, which is also the financial year.';

COMMENT ON TABLE dim_market IS 'Where the company sells, and its head office.';
COMMENT ON COLUMN dim_market.market_key IS 'Key.';
COMMENT ON COLUMN dim_market.name IS 'Name.';
COMMENT ON COLUMN dim_market.currency IS 'Its currency.';
COMMENT ON COLUMN dim_market.sells IS 'False for Head office.';

COMMENT ON TABLE dim_product IS 'The products.';
COMMENT ON COLUMN dim_product.product_key IS 'Key, the same as the operational id.';
COMMENT ON COLUMN dim_product.name IS 'Name.';
COMMENT ON COLUMN dim_product.category IS 'Moisturizers, Cleansers, Serums or Sun care.';
COMMENT ON COLUMN dim_product.size IS 'Contents.';
COMMENT ON COLUMN dim_product.launched_on IS 'Day it went on sale.';

COMMENT ON TABLE dim_customer IS 'Retailers and online customers.';
COMMENT ON COLUMN dim_customer.customer_key IS 'R and the id of a retailer, or C and the id of an online customer.';
COMMENT ON COLUMN dim_customer.kind IS 'retailer or online.';
COMMENT ON COLUMN dim_customer.name IS 'Name.';
COMMENT ON COLUMN dim_customer.city IS 'City of a retailer.';
COMMENT ON COLUMN dim_customer.market_key IS 'Market.';
COMMENT ON COLUMN dim_customer.first_order_on IS 'Day of the first order on record.';

COMMENT ON TABLE dim_employee IS 'Everyone who has worked at the company since 2023.';
COMMENT ON COLUMN dim_employee.employee_key IS 'Key, the same as the operational id.';
COMMENT ON COLUMN dim_employee.name IS 'Full name.';
COMMENT ON COLUMN dim_employee.title IS 'Job title.';
COMMENT ON COLUMN dim_employee.department IS 'Department.';
COMMENT ON COLUMN dim_employee.market_key IS 'Market or Head office.';
COMMENT ON COLUMN dim_employee.hired_on IS 'First day.';
COMMENT ON COLUMN dim_employee.left_on IS 'Last day. Empty while they work here.';

COMMENT ON TABLE dim_account IS 'The accounts, as a tree. Amounts are only recorded in the accounts without others below them.';
COMMENT ON COLUMN dim_account.account_key IS 'Key.';
COMMENT ON COLUMN dim_account.parent_key IS 'Account it is part of.';
COMMENT ON COLUMN dim_account.name IS 'Name.';
COMMENT ON COLUMN dim_account.sign IS '1 adds to its parent, -1 is taken away from it, 0 counts for nothing.';
COMMENT ON COLUMN dim_account.measure IS 'money, units (add up over months) or headcount (people at work in the month, which do not add up over months).';

COMMENT ON TABLE fact_sales IS 'One row per order line.';
COMMENT ON COLUMN fact_sales.order_line_id IS 'Operational id of the line.';
COMMENT ON COLUMN fact_sales.order_id IS 'Operational id of the order.';
COMMENT ON COLUMN fact_sales.date IS 'Day of the order.';
COMMENT ON COLUMN fact_sales.market_key IS 'Market.';
COMMENT ON COLUMN fact_sales.channel IS 'online or retail.';
COMMENT ON COLUMN fact_sales.product_key IS 'Product.';
COMMENT ON COLUMN fact_sales.customer_key IS 'Retailer or online customer.';
COMMENT ON COLUMN fact_sales.employee_key IS 'Seller of a retail order.';
COMMENT ON COLUMN fact_sales.units IS 'Units sold.';
COMMENT ON COLUMN fact_sales.currency IS 'Currency of the amounts without _gbp.';
COMMENT ON COLUMN fact_sales.list_amount IS 'Amount at the price list, before the discount.';
COMMENT ON COLUMN fact_sales.discount_amount IS 'Discount given.';
COMMENT ON COLUMN fact_sales.sales_amount IS 'Amount after the discount, before returns.';
COMMENT ON COLUMN fact_sales.sales_gbp IS 'sales_amount in pounds.';
COMMENT ON COLUMN fact_sales.cost_gbp IS 'Cost of the units, in pounds.';
COMMENT ON COLUMN fact_sales.returned_on IS 'Day it was returned, when it was.';
COMMENT ON COLUMN fact_sales.refund_gbp IS 'Refund for the return in pounds, at the exchange rate of the month it was returned, 0 without one.';

COMMENT ON TABLE fact_sales_budget IS 'Planned sales. The prices and costs are the ones known on 1 January of the year.';
COMMENT ON COLUMN fact_sales_budget.month IS 'First day of the month.';
COMMENT ON COLUMN fact_sales_budget.market_key IS 'Market.';
COMMENT ON COLUMN fact_sales_budget.channel IS 'online or retail.';
COMMENT ON COLUMN fact_sales_budget.product_key IS 'Product.';
COMMENT ON COLUMN fact_sales_budget.currency IS 'Currency of the amounts.';
COMMENT ON COLUMN fact_sales_budget.units IS 'Planned units.';
COMMENT ON COLUMN fact_sales_budget.sales_amount IS 'Planned sales after discounts, before returns.';
COMMENT ON COLUMN fact_sales_budget.cost_amount IS 'Planned cost of the units.';

COMMENT ON TABLE fact_finance IS 'Monthly amounts by market, account and scenario. Costs, expenses and returns are positive numbers.';
COMMENT ON COLUMN fact_finance.month IS 'First day of the month.';
COMMENT ON COLUMN fact_finance.market_key IS 'Market or Head office.';
COMMENT ON COLUMN fact_finance.account_key IS 'Account.';
COMMENT ON COLUMN fact_finance.scenario IS 'Actual, Budget or Forecast.';
COMMENT ON COLUMN fact_finance.currency IS 'Currency of the amount. Units and employees also carry it and need no conversion.';
COMMENT ON COLUMN fact_finance.amount IS 'Amount, units or people.';

COMMENT ON TABLE fact_stock IS 'Stock at the end of each month.';
COMMENT ON COLUMN fact_stock.counted_on IS 'Last day of the month.';
COMMENT ON COLUMN fact_stock.product_key IS 'Product.';
COMMENT ON COLUMN fact_stock.units IS 'Units in the warehouse.';
COMMENT ON COLUMN fact_stock.value_gbp IS 'Their cost, in pounds.';
COMMENT ON COLUMN fact_stock.units_received IS 'Units received from manufacturers in the month.';
COMMENT ON COLUMN fact_stock.units_sold IS 'Units sold in the month.';

COMMENT ON TABLE dim_supplier IS 'Manufacturers that make the products.';
COMMENT ON COLUMN dim_supplier.supplier_key IS 'Manufacturer.';
COMMENT ON COLUMN dim_supplier.name IS 'Name.';
COMMENT ON COLUMN dim_supplier.country IS 'Country.';
COMMENT ON COLUMN dim_supplier.makes IS 'What it makes for the company.';

COMMENT ON TABLE fact_purchase IS 'Orders to manufacturers, one row per order, each for one product.';
COMMENT ON COLUMN fact_purchase.purchase_order_id IS 'Order.';
COMMENT ON COLUMN fact_purchase.supplier_key IS 'Manufacturer.';
COMMENT ON COLUMN fact_purchase.product_key IS 'Product.';
COMMENT ON COLUMN fact_purchase.ordered_on IS 'Day of the order.';
COMMENT ON COLUMN fact_purchase.expected_on IS 'Day it had to arrive.';
COMMENT ON COLUMN fact_purchase.received_on IS 'Day it arrived, when it has.';
COMMENT ON COLUMN fact_purchase.units IS 'Units ordered.';
COMMENT ON COLUMN fact_purchase.cost_gbp IS 'Cost of the units, in pounds.';
COMMENT ON COLUMN fact_purchase.note IS 'What someone wrote about the order.';

COMMENT ON TABLE fact_exchange_rate IS 'Average rate of each month, up to April 2026.';
COMMENT ON COLUMN fact_exchange_rate.month IS 'First day of the month.';
COMMENT ON COLUMN fact_exchange_rate.currency IS 'NOK or SEK.';
COMMENT ON COLUMN fact_exchange_rate.gbp_per_unit IS 'How many pounds one unit of the currency is worth.';
