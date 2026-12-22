# Inventory and Purchasing Policy

- **Department:** Purchasing
- **Owner:** Purchasing Manager
- **Effective date:** 20 December 2026

This policy explains when to order or make more of a product, how to choose a vendor, and what to do when a delivery arrives. Stock, vendors and purchase orders are in the operational database, in the schemas `production` and `purchasing`.

## Making or buying

Each product is either made by the company or bought from vendors, as its record says (`makeflag`). The company makes its bikes and most components. It buys clothing, almost all accessories, and many of the parts used to build bikes.

When stock runs low, a product that is made needs a work order, and a product that is bought needs a purchase order. Production Control plans work orders. Purchasing places purchase orders.

## Stock levels

Each product has two levels:

- **Reorder point:** the stock at which to order or make more.
- **Safety stock level:** the minimum stock the company wants to have.

For almost every product, the reorder point is three quarters of the safety stock level. Stock therefore goes below the minimum before the reorder point is reached.

Act on each level in this way:

- **Below the safety stock level:** check the demand and any open order, and plan the next one.
- **At the reorder point or below it:** place the order the same business day, unless one that covers the need is already open.
- **No stock left:** tell the Purchasing Manager or the Production Control Manager, and the salespeople whose orders are affected.

## How to check the stock of a product

1. Add up the quantities in all its locations. A product can be in several.
2. Look at whether it is still sold. Products that have stopped selling can still have stock, and they are not reordered.
3. If a product has no stock record, its stock is unknown. Report it as unknown, because it is different from zero. This happens mostly with frames.
4. Compare the stock with the demand. Parts are used to build bikes, so their demand includes the units used in production as well as the units sold.

## How much to order

Each vendor has a minimum and a maximum quantity for each product, and an average delivery time in days. An order stays between the two quantities.

Order enough to cover the vendor's delivery time plus 30 days of demand, and to bring the stock back above the safety stock level. If the maximum quantity doesn't reach that, use a second vendor.

Before ordering more than 90 days of demand to get a lower price, ask the Finance Manager.

## Choosing a vendor

Each vendor has a credit rating from 1 (superior) to 5 (below average), and some vendors are preferred. When a product has a preferred vendor, buy from it. Use another vendor only when no preferred one is available.

When there are several preferred vendors, compare them in this order:

1. The share of units rejected on arrival
2. The delivery time, if the stock is below the reorder point
3. The price
4. The credit rating

The purchase order states the reason whenever a vendor that isn't preferred is used.

## New vendors

The Purchasing Manager approves new vendors. Before the first order, the vendor gives its company details, prices, delivery times and two customer references, and Quality Assurance checks a sample.

Nobody buys from a company owned by them, a relative or a close friend.

## Approval

The person who can approve a purchase order depends on its amount. The limits are in the Spending Approvals Policy.

## Receiving a delivery

Each purchase order line records the units ordered, received and rejected.

Shipping and Receiving counts the units and checks for damage on the day they arrive. Quality Assurance inspects them within 2 business days. Rejected units are kept apart and never used in production.

Purchasing asks the vendor for a replacement or a credit within 5 business days of a rejection.

## Vendor quality

Purchasing reviews each vendor's rejection rate every quarter. The rate is defined in the KPI Definitions.

| Rejection rate over the last 12 months | What to do                                                      |
| -------------------------------------- | --------------------------------------------------------------- |
| Up to 3%                               | Nothing                                                         |
| More than 3%, up to 5%                 | Ask the vendor for a plan to improve                            |
| More than 5%                           | Stop treating the vendor as preferred, and look for another one |

## Too much stock

Purchasing and Sales review slow products every quarter. A product with more than 12 months of demand in stock isn't reordered, and Marketing can propose a special offer for it under the Sales and Discounts Policy.

## Examples

**Stock below the reorder point.** A bought part has 355 units, and its reorder point is 375. Check for an open purchase order first. If there isn't one, place an order with a preferred vendor the same day.

**A cheaper vendor.** A vendor that isn't preferred offers a lower price than the preferred one. Buy from the preferred vendor. If the saving is large, the Purchasing Manager can review whether the other vendor should become preferred.
