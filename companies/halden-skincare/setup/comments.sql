-- Describes the operational database for anyone querying it, people and agents
-- alike.

DO $$
BEGIN
    EXECUTE format('COMMENT ON DATABASE %I IS %L', current_database(), $guide$
Operational database of Halden Skincare, a skin care company in London that sells online to individual customers and through retailers in the United Kingdom, Norway and Sweden.

What it is for: live records. Use it for specific records (one order, one retailer, one employee), for current status (stock, empty jobs, unpaid orders), for the records behind a figure (price changes, cost changes, late deliveries, expenses) and for every change: it is the only database that can be written to.

For totals, trends, comparisons, budgets and forecasts, use the warehouse database instead. It is rebuilt from this one every night at 02:00 (UTC).

Things to know:
- The records end on 30 April 2026. Treat that day as today: there are no orders, payments or expenses after it.
- Orders are in the market's currency: GBP in the United Kingdom, NOK in Norway and SEK in Sweden. finance.exchange_rates has what each is worth in pounds. Costs of products are always in pounds.
- Prices and amounts leave out VAT.
- The financial year is the calendar year.

Areas: sales (markets, customers, retailers, orders and returns), products (prices, costs and stock), purchasing (suppliers and purchase orders), people (jobs and employees) and finance (expenses and exchange rates).
$guide$);
END;
$$;

COMMENT ON SCHEMA sales IS 'Markets, individual customers, retailers, orders and returns. An online order has a customer_id; a retail order has a retailer_id and the employee_id of the seller who took it. order_lines join to orders on order_id, and returns to order_lines on order_line_id. Only online orders have returns.';
COMMENT ON SCHEMA products IS 'The twelve products, with every price and cost they have had and the stock counted on the last day of each month. The price or cost of a day is the row with the latest valid_from up to that day.';
COMMENT ON SCHEMA purchasing IS 'The manufacturers that make the products, and what was ordered from them. Halden has no factory of its own.';
COMMENT ON SCHEMA people IS 'Jobs and the people who hold them. A job without an employee whose left_on is empty is an empty job.';
COMMENT ON SCHEMA finance IS 'Every expense except the cost of products sold, and monthly exchange rates.';

COMMENT ON TABLE sales.markets IS 'Where the company sells, and its head office.';
COMMENT ON COLUMN sales.markets.id IS 'Id.';
COMMENT ON COLUMN sales.markets.name IS 'Name.';
COMMENT ON COLUMN sales.markets.currency IS 'Currency of its orders and expenses.';
COMMENT ON COLUMN sales.markets.sells IS 'False for Head office, which has expenses and no sales.';

COMMENT ON TABLE sales.customers IS 'People who bought online.';
COMMENT ON COLUMN sales.customers.id IS 'Id.';
COMMENT ON COLUMN sales.customers.name IS 'Full name.';
COMMENT ON COLUMN sales.customers.email IS 'Email address.';
COMMENT ON COLUMN sales.customers.market_id IS 'Market they live in.';
COMMENT ON COLUMN sales.customers.registered_on IS 'Day of their first order.';

COMMENT ON TABLE sales.retailers IS 'Shops, pharmacies, spas and other companies that buy to sell on or to use.';
COMMENT ON COLUMN sales.retailers.id IS 'Id.';
COMMENT ON COLUMN sales.retailers.name IS 'Name.';
COMMENT ON COLUMN sales.retailers.kind IS 'Kind of business.';
COMMENT ON COLUMN sales.retailers.city IS 'City.';
COMMENT ON COLUMN sales.retailers.market_id IS 'Market.';
COMMENT ON COLUMN sales.retailers.employee_id IS 'Seller who looks after it now. Its older orders keep the seller who took them.';
COMMENT ON COLUMN sales.retailers.payment_days IS 'Days it has to pay an order.';

COMMENT ON TABLE sales.orders IS 'One row per order.';
COMMENT ON COLUMN sales.orders.id IS 'Id.';
COMMENT ON COLUMN sales.orders.channel IS 'online or retail.';
COMMENT ON COLUMN sales.orders.market_id IS 'Market.';
COMMENT ON COLUMN sales.orders.customer_id IS 'Customer, for online orders.';
COMMENT ON COLUMN sales.orders.retailer_id IS 'Retailer, for retail orders.';
COMMENT ON COLUMN sales.orders.employee_id IS 'Seller who took it, for retail orders.';
COMMENT ON COLUMN sales.orders.currency IS 'Currency of its lines.';
COMMENT ON COLUMN sales.orders.ordered_on IS 'Day of the order. Sales count on this day.';
COMMENT ON COLUMN sales.orders.shipped_on IS 'Day it left the warehouse. Empty when it has not.';
COMMENT ON COLUMN sales.orders.payment_due_on IS 'Last day to pay it.';
COMMENT ON COLUMN sales.orders.paid_on IS 'Day it was paid. Empty when it is unpaid.';

COMMENT ON TABLE sales.order_lines IS 'The products of each order.';
COMMENT ON COLUMN sales.order_lines.id IS 'Id.';
COMMENT ON COLUMN sales.order_lines.order_id IS 'Order.';
COMMENT ON COLUMN sales.order_lines.product_id IS 'Product.';
COMMENT ON COLUMN sales.order_lines.units IS 'Units sold.';
COMMENT ON COLUMN sales.order_lines.unit_price IS 'Price list price of a unit on that day, before the discount.';
COMMENT ON COLUMN sales.order_lines.discount_percent IS 'Discount, as a percentage of the price.';
COMMENT ON COLUMN sales.order_lines.net_amount IS 'What the customer pays for the line, after the discount.';

COMMENT ON TABLE sales.returns IS 'Products sent back from online orders. They are refunded and thrown away, so they do not return to stock.';
COMMENT ON COLUMN sales.returns.id IS 'Id.';
COMMENT ON COLUMN sales.returns.order_line_id IS 'Order line.';
COMMENT ON COLUMN sales.returns.returned_on IS 'Day of the return. It lowers net sales on this day.';
COMMENT ON COLUMN sales.returns.units IS 'Units returned.';
COMMENT ON COLUMN sales.returns.refund IS 'Amount refunded, in the currency of the order.';
COMMENT ON COLUMN sales.returns.reason IS 'Reason the customer gave.';

COMMENT ON TABLE products.products IS 'The products.';
COMMENT ON COLUMN products.products.id IS 'Id.';
COMMENT ON COLUMN products.products.name IS 'Name.';
COMMENT ON COLUMN products.products.category IS 'Moisturizers, Cleansers, Serums or Sun care.';
COMMENT ON COLUMN products.products.size IS 'Contents.';
COMMENT ON COLUMN products.products.launched_on IS 'Day it went on sale.';

COMMENT ON TABLE products.prices IS 'Every price list, by product and market.';
COMMENT ON COLUMN products.prices.id IS 'Id.';
COMMENT ON COLUMN products.prices.product_id IS 'Product.';
COMMENT ON COLUMN products.prices.market_id IS 'Market.';
COMMENT ON COLUMN products.prices.online_price IS 'Price in the online store, in the currency of the market.';
COMMENT ON COLUMN products.prices.retailer_price IS 'Price for retailers before discounts, in the currency of the market.';
COMMENT ON COLUMN products.prices.valid_from IS 'First day of the price.';
COMMENT ON COLUMN products.prices.reason IS 'Why the price was set.';

COMMENT ON TABLE products.costs IS 'What each product costs, in pounds.';
COMMENT ON COLUMN products.costs.id IS 'Id.';
COMMENT ON COLUMN products.costs.product_id IS 'Product.';
COMMENT ON COLUMN products.costs.unit_cost_gbp IS 'Cost of a unit, in pounds.';
COMMENT ON COLUMN products.costs.valid_from IS 'First day of the cost.';
COMMENT ON COLUMN products.costs.reason IS 'Why the cost changed.';

COMMENT ON TABLE products.stock_counts IS 'Units in the warehouse at the end of each month.';
COMMENT ON COLUMN products.stock_counts.counted_on IS 'Last day of the month.';
COMMENT ON COLUMN products.stock_counts.product_id IS 'Product.';
COMMENT ON COLUMN products.stock_counts.units IS 'Units counted.';

COMMENT ON TABLE purchasing.suppliers IS 'The manufacturers.';
COMMENT ON COLUMN purchasing.suppliers.id IS 'Id.';
COMMENT ON COLUMN purchasing.suppliers.name IS 'Name.';
COMMENT ON COLUMN purchasing.suppliers.country IS 'Country.';
COMMENT ON COLUMN purchasing.suppliers.makes IS 'What it makes for Halden.';

COMMENT ON TABLE purchasing.purchase_orders IS 'Products ordered from manufacturers, one product per order.';
COMMENT ON COLUMN purchasing.purchase_orders.id IS 'Id.';
COMMENT ON COLUMN purchasing.purchase_orders.supplier_id IS 'Supplier.';
COMMENT ON COLUMN purchasing.purchase_orders.product_id IS 'Product.';
COMMENT ON COLUMN purchasing.purchase_orders.ordered_on IS 'Day of the order.';
COMMENT ON COLUMN purchasing.purchase_orders.expected_on IS 'Day the supplier promised.';
COMMENT ON COLUMN purchasing.purchase_orders.received_on IS 'Day it arrived. Empty when it has not.';
COMMENT ON COLUMN purchasing.purchase_orders.units IS 'Units ordered.';
COMMENT ON COLUMN purchasing.purchase_orders.unit_cost_gbp IS 'Cost of a unit, in pounds.';
COMMENT ON COLUMN purchasing.purchase_orders.note IS 'Anything unusual about the order.';

COMMENT ON TABLE people.jobs IS 'Every job the company has approved, filled or empty.';
COMMENT ON COLUMN people.jobs.id IS 'Id.';
COMMENT ON COLUMN people.jobs.title IS 'Title.';
COMMENT ON COLUMN people.jobs.department IS 'Department.';
COMMENT ON COLUMN people.jobs.market_id IS 'Market or Head office.';
COMMENT ON COLUMN people.jobs.monthly_pay IS 'Monthly pay for 2026, in the currency of the market, before employer''s contributions of 15%. It rises 3% every January.';
COMMENT ON COLUMN people.jobs.note IS 'Why the job is empty, when it is.';

COMMENT ON TABLE people.employees IS 'Everyone who has held a job since 2023.';
COMMENT ON COLUMN people.employees.id IS 'Id.';
COMMENT ON COLUMN people.employees.job_id IS 'Job.';
COMMENT ON COLUMN people.employees.first_name IS 'First name.';
COMMENT ON COLUMN people.employees.last_name IS 'Last name.';
COMMENT ON COLUMN people.employees.email IS 'Work email address.';
COMMENT ON COLUMN people.employees.hired_on IS 'First day.';
COMMENT ON COLUMN people.employees.left_on IS 'Last day. Empty while they work here.';
COMMENT ON COLUMN people.employees.leaving_reason IS 'Why they left.';

COMMENT ON TABLE finance.exchange_rates IS 'Average rate of each month.';
COMMENT ON COLUMN finance.exchange_rates.month IS 'First day of the month.';
COMMENT ON COLUMN finance.exchange_rates.currency IS 'Currency.';
COMMENT ON COLUMN finance.exchange_rates.gbp_per_unit IS 'How many pounds one unit of the currency is worth.';

COMMENT ON TABLE finance.expenses IS 'Every expense except the cost of products sold. A refund is a negative amount.';
COMMENT ON COLUMN finance.expenses.id IS 'Id.';
COMMENT ON COLUMN finance.expenses.spent_on IS 'Day of the expense.';
COMMENT ON COLUMN finance.expenses.market_id IS 'Market or Head office.';
COMMENT ON COLUMN finance.expenses.department IS 'Department.';
COMMENT ON COLUMN finance.expenses.account IS 'Account in the finance reports.';
COMMENT ON COLUMN finance.expenses.description IS 'What it was for.';
COMMENT ON COLUMN finance.expenses.amount IS 'Amount, in the currency of the market.';
COMMENT ON COLUMN finance.expenses.currency IS 'Currency.';
