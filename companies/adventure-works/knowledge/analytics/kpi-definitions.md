# KPI Definitions

- **Department:** Finance
- **Owner:** Chief Financial Officer
- **Effective date:** 20 December 2026

This document defines how Adventure Works Cycles calculates its main figures, so that the same question always gets the same answer. Unless it says otherwise, the tables are in the data warehouse.

## Rules for every figure

- **Periods:** compare periods of the same length, and only complete ones. If the last month has sales for only some of its days, leave it out or say it is partial.
- **Year:** "this year" can mean the calendar year or the fiscal year, so state which one a figure uses. The fiscal year runs from July to June and is named after the year it ends.
- **Channels:** online sales are in `factinternetsales` and reseller sales in `factresellersales`. Add them for company totals. Show prices, discounts and margins separately for each channel.
- **Currency:** sales amounts are in US dollars. Finance amounts are in the currency of each organization.
- **Reseller trends:** reseller orders arrive in one or two batches a month. Judge trends by quarter or by three-month totals.

## Sales

### Net sales

What customers were charged for products after discounts, before tax and shipping. It is the sum of `salesamount`.

Net sales in the finance accounts is a different figure. It includes sales between the company's own organizations and subtracts returns and discounts. When a question is about customers, products or territories, use the sales tables. When it is about profit or budget, use the finance accounts.

### Sales growth

The change in net sales from one period to another of the same length: (current period − earlier period) ÷ earlier period. Compare with the same period of the previous year, because sales go up and down through the year.

### Average order value

Net sales divided by the number of orders, counting each `salesordernumber` once. Calculate it for each channel, because reseller orders are many times larger than online orders.

### Discount rate

The share of the undiscounted amount given as discounts: the sum of `discountamount` divided by the sum of `extendedamount`.

### Quota attainment

A salesperson's reseller sales in a calendar quarter divided by their quota for that quarter. Sales come from `factresellersales` and quotas from `factsalesquota`, matched by `employeekey` and quarter. For a team, divide the total sales by the total quotas, which gives larger quotas more weight than averaging the percentages.

## Profitability

### Gross margin

Net sales minus the standard cost of the products: the sum of `salesamount` minus the sum of `totalproductcost`. The cost is the one on the order date.

### Gross margin percentage

Gross margin divided by net sales. Add up the amounts first, then divide. Averaging the percentage of each line gives a wrong result.

Online margins are far higher than reseller margins, because online customers pay the list price. The company's total margin therefore changes when the share of each channel changes, even if neither channel's margin does.

### Operating profit

Gross margin from the finance accounts minus operating expenses, such as salaries, marketing, rent and depreciation. It comes from `factfinance`.

Gross margin in the finance accounts is also reduced by cost variances, so it differs from the one calculated from the sales tables.

### Net income

Operating profit, plus other income and expenses, such as interest, minus taxes.

### How to calculate figures from the finance accounts

1. Choose one scenario: Actual, Budget or Forecast. Amounts from different scenarios are never added together.
2. Amounts are only posted to the lowest accounts of the tree in `dimaccount`. A total is the sum of the accounts under it.
3. Follow each account's `operator` on the way up: `+` adds to the parent account and `-` subtracts from it.
4. Convert each organization's amounts to US dollars before adding organizations together. Divide by the average of `averagerate` for that month in `factcurrencyrate`, which gives units of the currency per US dollar.
5. Revenue and expenses add up over the months. Assets, liabilities and headcount are levels, so use the last month of the period.

### Budget variance

The actual amount minus the budgeted amount for the same months, organizations and accounts. As a percentage, divide it by the budgeted amount.

A positive variance is favorable for revenue and profit, and unfavorable for expenses. State which one it is.

## Customers

### Active customers

Customers with at least one order in the period. Count individuals by `customerkey` and resellers by `resellerkey`.

### Repeat purchase rate

Of the individual customers who have ever bought, the share with more than one order. Recent customers have had less time to return, so compare groups of customers by the date of their first purchase.

## Production and purchasing

These figures come from the operational database.

### Scrap rate

Units scrapped divided by units ordered in work orders that ended in the period: the sum of `scrappedqty` divided by the sum of `orderqty`, in `production.workorder`.

### Work orders on time

The share of finished work orders whose `enddate` is on or before their `duedate`.

### Vendor rejection rate

Units rejected on arrival divided by units received: the sum of `rejectedqty` divided by the sum of `receivedqty`, in `purchasing.purchaseorderdetail`.

### Inventory value

The quantity of each product in stock times its current standard cost, from `production.productinventory` and `production.product`.

### Days of inventory

How many days of sales the stock would cover: the inventory value divided by the average daily cost of sales over the last 12 complete months. The cost of sales is the sum of `totalproductcost` in both sales tables. It is an estimate, because the stock also includes parts and unfinished products.

## Call center

### Issue rate

Issues raised divided by calls received: the sum of `issuesraised` divided by the sum of `calls`, in `factcallcenter`.

### Service grade

A service level score between 0 and 1, recorded for each shift. The source doesn't say how it is calculated, or whether a higher score is better. Report it as it is, and leave out conclusions about good or bad service.
