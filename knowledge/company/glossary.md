# Glossary

- **Department:** Executive
- **Owner:** Chief Executive Officer
- **Effective date:** 20 December 2026

This glossary explains the words that Adventure Works Cycles uses in its documents, reports and databases. Formulas are in the KPI Definitions.

## Customers and sales

- **Individual customer:** a person who buys in the online store for their own use.
- **Reseller:** a business that buys products to sell them again, such as a bike shop. The operational database calls resellers stores.
- **Channel:** one of the two ways the company sells, online or through resellers.
- **Territory:** one of the ten areas the company sells in. A sale belongs to the territory of its customer.
- **Salesperson:** an employee who takes orders from resellers. They are sales representatives or regional sales managers.
- **Quota:** the sales a salesperson is expected to make in a quarter.
- **Commission:** the share of a sale paid to the salesperson.
- **Order line:** one product on an order, with its quantity, price and discount.
- **Special offer:** a discount with a percentage, dates and a list of products. The data warehouse calls it a promotion.
- **Volume discount:** a special offer for resellers who order many units of a product on one order line.

## Prices and money

- **List price:** the normal selling price of a product, which online customers pay before any discount.
- **Wholesale price:** the lower price that resellers pay.
- **Standard cost:** what the company expects to pay to make or buy one unit of a product.
- **Net sales:** what customers were charged for products after discounts, before tax and shipping.
- **Gross margin:** net sales minus the standard cost of the products sold.
- **Selling below cost:** selling a product for less than its standard cost.
- **Operating expenses:** the costs of running the company, such as salaries, rent and marketing. The cost of the products isn't included.
- **Operating profit or loss:** the gross margin minus the operating expenses.
- **Net income:** the operating profit, plus other income and expenses, minus taxes.
- **Subtotal:** the total of an order before tax and shipping.
- **Freight:** the charge for shipping an order.

## Finance

- **Fiscal year:** the company's financial year, from 1 July to 30 June. It is named after the year it ends.
- **Scenario:** the kind of financial figure: actual, budget or forecast.
- **Budget:** the plan for the fiscal year.
- **Forecast:** the result the company now expects for the fiscal year.
- **Variance:** the difference between an actual figure and its budget. In the list of accounts, Variances has another meaning: the difference between the real and the standard cost of products.
- **Organization:** a part of the company with its own accounts, such as the Northwest Division or Canada.
- **Department group:** a group of departments that expenses are recorded for, such as Manufacturing.

## Products

- **Product:** one item with its own number. Each size and color is a separate product.
- **Model:** a group of products that differ only in size or color, such as Mountain-200.
- **Category and subcategory:** the groups products belong to, such as Bikes and Road Bikes.
- **Finished product:** a product that is sold. In the databases, it has `finishedgoodsflag` set to true.
- **Part:** an item used to build products and never sold.
- **Component:** in the sales categories, a bicycle part that is sold, such as a frame or a wheel. In a bill of materials, anything used to build another product.

## Production and quality

- **Work order:** an instruction to make a quantity of one product by a due date.
- **Work center:** a place in the factory where one kind of work is done, such as Frame Welding or Final Assembly.
- **Bill of materials:** the list of parts needed to build a product, with the quantity of each.
- **Scrap:** units that failed inspection and can't be used.
- **Scrap reason:** why the units of a work order were scrapped.

## Stock and purchasing

- **Vendor:** a company that Adventure Works Cycles buys from.
- **Preferred vendor:** a vendor to use before others that sell the same product.
- **Purchase order:** an order the company places with a vendor. An order from a customer is a sales order.
- **Safety stock level:** the minimum stock the company wants to have of a product.
- **Reorder point:** the stock at which to order or make more of a product.
- **Lead time:** the days between placing an order with a vendor and receiving it.
- **Rejected units:** units from a vendor that failed inspection when they arrived.

## Systems

- **Operational database:** the database with live records, such as orders, customers, stock and employees. Changes are made here.
- **Data warehouse:** the database for totals, trends and comparisons over time. It is rebuilt from the operational database every night at 02:00 UTC and can't be changed directly. A change made during the day appears in it the next day.
