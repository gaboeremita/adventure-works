# Financial Reporting

- **Department:** Finance
- **Owner:** Chief Financial Officer
- **Effective date:** 20 December 2026

This document explains where the company's financial figures come from, how to read them, and which reports Finance prepares. The formulas are in the KPI Definitions.

## Where the figures come from

The finance accounts are in the data warehouse, in the table `factfinance`. Each amount belongs to a month, an account, an organization, a department group and a scenario.

The accounts are kept for ten organizations: the five divisions in the United States, and Canada, the United Kingdom, France, Germany and Australia. They match the ten sales territories.

## The three scenarios

- **Actual:** what happened.
- **Budget:** the plan for the fiscal year.
- **Forecast:** what the company now expects for the current fiscal year. It uses the actual figures for closed months, and an adjusted budget for the rest.

Use Actual for questions about the past. Compare Actual with Budget to see whether the company followed its plan. Use Forecast for questions about how the current year will end.

## Closed months

The finance accounts are closed later than sales are recorded. The last month with actual figures can therefore be earlier than the last month with sales. Check which month is the last one, and say so in the answer.

Finance closes each month within 10 business days of its end. After that, the figures change only with the approval of the Finance Manager.

## Finance accounts or sales tables

| Question                                                | Source           |
| ------------------------------------------------------- | ---------------- |
| Profit, expenses, budget, forecast, assets and debts    | Finance accounts |
| Sales by customer, product, channel, salesperson or day | Sales tables     |

Trade sales in the finance accounts are the monthly totals of the sales tables. Small differences come from converting currencies. Net sales in the finance accounts also include sales between the company's own organizations, and subtract returns and discounts.

## Things to be careful with

- **Currencies:** each organization's amounts are in its own currency. Convert them before adding them together.
- **Department groups:** trade sales and their cost are booked to Research and Development. Don't calculate the profit of a department group. Compare its expenses with its budget.
- **Headcount:** the Headcount account doesn't match the employee records. For the number of employees, use the employee records.
- **Ownership:** the company owns only part of some organizations, as the table `dimorganization` shows.

Reports show the full amounts of every organization, whatever share the company owns. When the question is about the profit that belongs to the company, say that the figure includes the part of other owners.

## Reports

Finance prepares these reports:

| Report              | When                                              | For whom                                        | What it shows                                                                                           |
| ------------------- | ------------------------------------------------- | ----------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| Monthly results     | Within 15 business days of the end of the month   | Chief Executive Officer and the vice presidents | Net sales, gross margin, expenses and operating profit, against the budget and the same month last year |
| Department expenses | Monthly                                           | Each department manager                         | The department's expenses against its budget                                                            |
| Quarterly review    | Within 20 business days of the end of the quarter | Chief Executive Officer                         | The goals of the Strategy and Priorities document, the new forecast and the main risks                  |
| Yearly results      | Within 45 days of the end of the fiscal year      | Chief Executive Officer and owners              | The full year, with the balance sheet                                                                   |

## Explaining a difference from the budget

A difference is explained when it is more than 5% of the budget and more than $10,000 in the month. The manager responsible gives the reason within 5 business days.

An explanation answers four questions:

1. What caused the difference?
2. Will it happen again, or was it only once?
3. How does it change the forecast for the year?
4. What is being done about it?

## The yearly budget

The budget is prepared in this order, before the fiscal year starts on 1 July:

1. **March:** the Chief Executive Officer and the Chief Financial Officer set the goals.
2. **April:** each department sends its budget.
3. **May:** Finance joins the budgets and reviews them with the departments.
4. **June:** the Chief Executive Officer approves the final budget.

The approved budget doesn't change during the year. New expectations go in the forecast.

## How to present figures

Every report follows these rules:

- Say the period, the currency and the source of each figure.
- Compare each figure with the budget or with the same period last year.
- Put the main result first, and the bad news with it.
- Separate what the figures show from what is an opinion.
- Mark partial months and estimates.

## Sharing financial information

Financial results are confidential. They are shared outside the company only with the approval of the Chief Financial Officer. Salaries of individual people are shared only with Human Resources, the person's managers and the Chief Financial Officer.
