-- Tables of Halden Skincare's data warehouse: a star schema.

CREATE TABLE dim_date (
    date date PRIMARY KEY,
    day_name text NOT NULL,
    month date NOT NULL,
    month_name text NOT NULL,
    month_number smallint NOT NULL,
    quarter smallint NOT NULL,
    year smallint NOT NULL
);

CREATE TABLE dim_market (
    market_key integer PRIMARY KEY,
    name text NOT NULL,
    currency char(3) NOT NULL,
    sells boolean NOT NULL
);

CREATE TABLE dim_product (
    product_key integer PRIMARY KEY,
    name text NOT NULL,
    category text NOT NULL,
    size text NOT NULL,
    launched_on date NOT NULL
);

CREATE TABLE dim_customer (
    customer_key text PRIMARY KEY,
    kind text NOT NULL,
    name text NOT NULL,
    city text,
    market_key integer NOT NULL REFERENCES dim_market,
    first_order_on date
);

CREATE TABLE dim_employee (
    employee_key integer PRIMARY KEY,
    name text NOT NULL,
    title text NOT NULL,
    department text NOT NULL,
    market_key integer NOT NULL REFERENCES dim_market,
    hired_on date NOT NULL,
    left_on date
);

CREATE TABLE dim_account (
    account_key text PRIMARY KEY,
    parent_key text REFERENCES dim_account,
    name text NOT NULL,
    sign smallint NOT NULL,
    measure text NOT NULL
);

CREATE TABLE fact_sales (
    order_line_id integer PRIMARY KEY,
    order_id integer NOT NULL,
    date date NOT NULL REFERENCES dim_date,
    market_key integer NOT NULL REFERENCES dim_market,
    channel text NOT NULL,
    product_key integer NOT NULL REFERENCES dim_product,
    customer_key text NOT NULL REFERENCES dim_customer,
    employee_key integer REFERENCES dim_employee,
    units integer NOT NULL,
    currency char(3) NOT NULL,
    list_amount numeric(12, 2) NOT NULL,
    discount_amount numeric(12, 2) NOT NULL,
    sales_amount numeric(12, 2) NOT NULL,
    sales_gbp numeric(14, 4) NOT NULL,
    cost_gbp numeric(14, 4) NOT NULL,
    returned_on date,
    refund_gbp numeric(14, 4) NOT NULL
);

CREATE TABLE fact_sales_budget (
    month date NOT NULL REFERENCES dim_date,
    market_key integer NOT NULL REFERENCES dim_market,
    channel text NOT NULL,
    product_key integer NOT NULL REFERENCES dim_product,
    currency char(3) NOT NULL,
    units integer NOT NULL,
    sales_amount numeric(14, 2) NOT NULL,
    cost_amount numeric(14, 2) NOT NULL,
    PRIMARY KEY (month, market_key, channel, product_key)
);

CREATE TABLE fact_finance (
    month date NOT NULL REFERENCES dim_date,
    market_key integer NOT NULL REFERENCES dim_market,
    account_key text NOT NULL REFERENCES dim_account,
    scenario text NOT NULL,
    currency char(3) NOT NULL,
    amount numeric(14, 2) NOT NULL,
    PRIMARY KEY (month, market_key, account_key, scenario)
);

CREATE TABLE fact_stock (
    counted_on date NOT NULL,
    product_key integer NOT NULL REFERENCES dim_product,
    units integer NOT NULL,
    value_gbp numeric(14, 2) NOT NULL,
    units_received integer NOT NULL,
    units_sold integer NOT NULL,
    PRIMARY KEY (counted_on, product_key)
);

CREATE TABLE dim_supplier (
    supplier_key integer PRIMARY KEY,
    name text NOT NULL,
    country text NOT NULL,
    makes text NOT NULL
);

CREATE TABLE fact_purchase (
    purchase_order_id integer PRIMARY KEY,
    supplier_key integer NOT NULL REFERENCES dim_supplier,
    product_key integer NOT NULL REFERENCES dim_product,
    ordered_on date NOT NULL,
    expected_on date NOT NULL,
    received_on date,
    units integer NOT NULL,
    cost_gbp numeric(14, 2) NOT NULL,
    note text
);

CREATE TABLE fact_exchange_rate (
    month date NOT NULL REFERENCES dim_date,
    currency char(3) NOT NULL,
    gbp_per_unit numeric(10, 6) NOT NULL,
    PRIMARY KEY (month, currency)
);

CREATE INDEX ON fact_sales (date);
CREATE INDEX ON fact_sales (customer_key);
