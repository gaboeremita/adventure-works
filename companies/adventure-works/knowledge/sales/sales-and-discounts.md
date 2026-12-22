# Sales and Discounts Policy

- **Department:** Sales
- **Owner:** Vice President of Sales
- **Effective date:** 20 December 2026

This policy explains which prices customers pay, how special offers work, and who can approve a discount. The current offers, with their percentages, dates and products, are in the special offers table of the operational database (`sales.specialoffer`).

## Prices

- **Individual customers** buy online at the list price.
- **Resellers** buy through a salesperson at wholesale prices, a little under 60% of the list price on average.

Wholesale prices are only for resellers with an account. An individual who asks for a wholesale price is directed to the online store.

## How special offers work

A special offer is a discount with a percentage, a start date, an end date and a list of products. Every order line has exactly one offer, or none, so two offers never add up on the same line.

An offer is either for individual customers or for resellers. These are the kinds of offers:

- **Volume discount:** for resellers who order many units of a product. The quantity that counts is the one on a single order line, and each quantity range has its own percentage.
- **Seasonal discount:** for a product during part of the year.
- **New product:** to introduce a model.
- **Excess inventory:** to sell stock the company has too much of.
- **Discontinued product:** to sell the last units of a model.

An offer applies when all of these are true:

1. The order date is between its start date and its end date.
2. The product is on its list.
3. The customer is of the kind it is for.
4. The quantity on the line is within its range.

Offers expire, volume discounts included. Check the dates each time, even for a discount the customer has had before.

## Why discounts need care

Wholesale prices leave little room for discounts. Many bikes are sold to resellers for close to their standard cost, and road and touring bikes have sold for less than it on average, even without a discount. On those bikes, any discount adds to the loss.

Accessories leave the most room in the reseller channel. Online sales leave far more than reseller sales, because customers pay the list price.

Before recommending a discount, calculate the gross margin of the line after it: the discounted price minus the standard cost, times the quantity.

## Who can approve a discount

A discount from a current special offer needs no approval when the order meets its conditions.

Any discount beyond the current offers needs approval from someone with enough authority for the total discount on the line:

| Total discount on the line | Who approves it         |
| -------------------------- | ----------------------- |
| Up to 5%                   | Regional sales manager  |
| More than 5%, up to 15%    | Vice President of Sales |
| More than 15%              | Chief Financial Officer |

If the discounted price is below the standard cost, the Chief Financial Officer approves it, whatever the percentage.

Sales representatives can request a discount but can't approve one.

## Requesting a discount

A request states:

- the customer, and whether they are a reseller or an individual
- the products and the quantity of each
- the percentage requested
- the gross margin of each line after the discount
- the reason, such as a competitor's price or a large order

Reasons that don't justify a discount on their own are a salesperson's quota, the end of a quarter, or a discount the customer had in the past.

## Creating a special offer

Marketing proposes new offers, and the Vice President of Sales approves them. The Chief Financial Officer also approves an offer of more than 20%, or one that takes a product below its standard cost.

Every new offer has an end date, a list of products and a written reason. Offers for excess inventory or discontinued products also state how many units are left to sell.

## Examples

**An offer that applies.** A reseller orders 20 units of one helmet on a single line. If a volume discount for 15 to 24 units is current and includes that helmet, it applies, and nobody needs to approve it.

**An offer that doesn't apply.** A reseller orders 10 units each of two helmets. The volume discount for 15 to 24 units doesn't apply, because no line reaches 15 units.

**A discount beyond the offers.** A reseller asks for 15% on 12 road bikes. Check the current offers first. If none gives 15%, calculate the margin. Road bikes are often sold near or below cost, so the request probably goes to the Chief Financial Officer.

## What an assistant can do

An AI assistant can check the offers, calculate the margin, recommend a decision and say who has to approve it. A person makes the decision.
