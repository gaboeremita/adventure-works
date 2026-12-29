-- Tables of the AdventureWorks data warehouse: a star schema in the layout of
-- Microsoft's AdventureWorksDW, with lowercase names.

CREATE TABLE dimdate (
    datekey integer PRIMARY KEY,
    fulldatealternatekey date NOT NULL UNIQUE,
    daynumberofweek smallint NOT NULL,
    englishdaynameofweek text NOT NULL,
    daynumberofmonth smallint NOT NULL,
    daynumberofyear smallint NOT NULL,
    weeknumberofyear smallint NOT NULL,
    englishmonthname text NOT NULL,
    monthnumberofyear smallint NOT NULL,
    calendarquarter smallint NOT NULL,
    calendaryear smallint NOT NULL,
    calendarsemester smallint NOT NULL,
    fiscalquarter smallint NOT NULL,
    fiscalyear smallint NOT NULL,
    fiscalsemester smallint NOT NULL
);

CREATE TABLE dimcurrency (
    currencykey integer PRIMARY KEY,
    currencyalternatekey char(3) NOT NULL UNIQUE,
    currencyname text NOT NULL
);

CREATE TABLE dimsalesterritory (
    salesterritorykey integer PRIMARY KEY,
    salesterritoryalternatekey integer NOT NULL UNIQUE,
    salesterritoryregion text NOT NULL,
    salesterritorycountry text NOT NULL,
    salesterritorygroup text NOT NULL
);

CREATE TABLE dimgeography (
    geographykey integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    city text NOT NULL,
    stateprovincecode text NOT NULL,
    stateprovincename text NOT NULL,
    countryregioncode text NOT NULL,
    englishcountryregionname text NOT NULL,
    postalcode text NOT NULL,
    salesterritorykey integer NOT NULL REFERENCES dimsalesterritory,
    UNIQUE (city, stateprovincecode, countryregioncode, postalcode)
);

CREATE TABLE dimcustomer (
    customerkey integer PRIMARY KEY,
    geographykey integer REFERENCES dimgeography,
    customeralternatekey text NOT NULL UNIQUE,
    title text,
    firstname text NOT NULL,
    middlename text,
    lastname text NOT NULL,
    suffix text,
    birthdate date,
    maritalstatus char(1),
    gender char(1),
    emailaddress text,
    phone text,
    addressline1 text,
    addressline2 text,
    yearlyincome text,
    totalchildren smallint,
    numberchildrenathome smallint,
    englisheducation text,
    englishoccupation text,
    houseownerflag boolean,
    numbercarsowned smallint,
    commutedistance text,
    datefirstpurchase date
);

CREATE TABLE dimreseller (
    resellerkey integer PRIMARY KEY,
    geographykey integer REFERENCES dimgeography,
    reselleralternatekey text NOT NULL UNIQUE,
    resellername text NOT NULL,
    businesstype text,
    numberemployees integer,
    yearopened smallint,
    specialty text,
    squarefeet integer,
    annualsales numeric(19, 4),
    annualrevenue numeric(19, 4),
    bankname text,
    addressline1 text,
    addressline2 text
);

CREATE TABLE dimproductcategory (
    productcategorykey integer PRIMARY KEY,
    englishproductcategoryname text NOT NULL
);

CREATE TABLE dimproductsubcategory (
    productsubcategorykey integer PRIMARY KEY,
    englishproductsubcategoryname text NOT NULL,
    productcategorykey integer NOT NULL REFERENCES dimproductcategory
);

CREATE TABLE dimproduct (
    productkey integer PRIMARY KEY,
    productalternatekey text NOT NULL UNIQUE,
    productsubcategorykey integer REFERENCES dimproductsubcategory,
    englishproductname text NOT NULL,
    englishdescription text,
    modelname text,
    color text,
    size text,
    sizeunitmeasurecode text,
    weight numeric(8, 2),
    weightunitmeasurecode text,
    productline text,
    class text,
    style text,
    standardcost numeric(19, 4) NOT NULL,
    listprice numeric(19, 4) NOT NULL,
    finishedgoodsflag boolean NOT NULL,
    safetystocklevel smallint NOT NULL,
    reorderpoint smallint NOT NULL,
    daystomanufacture integer NOT NULL,
    startdate date NOT NULL,
    enddate date,
    status text
);

CREATE TABLE dimpromotion (
    promotionkey integer PRIMARY KEY,
    englishpromotionname text NOT NULL,
    englishpromotiontype text NOT NULL,
    englishpromotioncategory text NOT NULL,
    discountpct numeric(10, 4) NOT NULL,
    startdate date NOT NULL,
    enddate date NOT NULL,
    minqty integer NOT NULL,
    maxqty integer
);

CREATE TABLE dimemployee (
    employeekey integer PRIMARY KEY,
    parentemployeekey integer REFERENCES dimemployee,
    employeenationalidalternatekey text NOT NULL UNIQUE,
    salesterritorykey integer REFERENCES dimsalesterritory,
    firstname text NOT NULL,
    middlename text,
    lastname text NOT NULL,
    title text NOT NULL,
    departmentname text,
    loginid text NOT NULL,
    emailaddress text,
    phone text,
    hiredate date NOT NULL,
    birthdate date NOT NULL,
    maritalstatus char(1) NOT NULL,
    gender char(1) NOT NULL,
    salariedflag boolean NOT NULL,
    payfrequency smallint,
    baserate numeric(19, 4),
    vacationhours smallint NOT NULL,
    sickleavehours smallint NOT NULL,
    currentflag boolean NOT NULL,
    salespersonflag boolean NOT NULL,
    status text
);

CREATE TABLE dimsalesreason (
    salesreasonkey integer PRIMARY KEY,
    salesreasonname text NOT NULL,
    salesreasonreasontype text NOT NULL
);

CREATE TABLE factinternetsales (
    salesordernumber text NOT NULL,
    salesorderlinenumber smallint NOT NULL,
    productkey integer NOT NULL REFERENCES dimproduct,
    orderdatekey integer NOT NULL REFERENCES dimdate,
    duedatekey integer NOT NULL REFERENCES dimdate,
    shipdatekey integer REFERENCES dimdate,
    customerkey integer NOT NULL REFERENCES dimcustomer,
    promotionkey integer NOT NULL REFERENCES dimpromotion,
    currencykey integer NOT NULL REFERENCES dimcurrency,
    salesterritorykey integer NOT NULL REFERENCES dimsalesterritory,
    revisionnumber smallint NOT NULL,
    orderquantity smallint NOT NULL,
    unitprice numeric(19, 4) NOT NULL,
    extendedamount numeric(19, 4) NOT NULL,
    unitpricediscountpct numeric(10, 4) NOT NULL,
    discountamount numeric(19, 4) NOT NULL,
    productstandardcost numeric(19, 4) NOT NULL,
    totalproductcost numeric(19, 4) NOT NULL,
    salesamount numeric(19, 4) NOT NULL,
    taxamt numeric(19, 4) NOT NULL,
    freight numeric(19, 4) NOT NULL,
    carriertrackingnumber text,
    customerponumber text,
    orderdate timestamp NOT NULL,
    duedate timestamp NOT NULL,
    shipdate timestamp,
    PRIMARY KEY (salesordernumber, salesorderlinenumber)
);

CREATE TABLE factresellersales (
    salesordernumber text NOT NULL,
    salesorderlinenumber smallint NOT NULL,
    productkey integer NOT NULL REFERENCES dimproduct,
    orderdatekey integer NOT NULL REFERENCES dimdate,
    duedatekey integer NOT NULL REFERENCES dimdate,
    shipdatekey integer REFERENCES dimdate,
    resellerkey integer NOT NULL REFERENCES dimreseller,
    employeekey integer NOT NULL REFERENCES dimemployee,
    promotionkey integer NOT NULL REFERENCES dimpromotion,
    currencykey integer NOT NULL REFERENCES dimcurrency,
    salesterritorykey integer NOT NULL REFERENCES dimsalesterritory,
    revisionnumber smallint NOT NULL,
    orderquantity smallint NOT NULL,
    unitprice numeric(19, 4) NOT NULL,
    extendedamount numeric(19, 4) NOT NULL,
    unitpricediscountpct numeric(10, 4) NOT NULL,
    discountamount numeric(19, 4) NOT NULL,
    productstandardcost numeric(19, 4) NOT NULL,
    totalproductcost numeric(19, 4) NOT NULL,
    salesamount numeric(19, 4) NOT NULL,
    taxamt numeric(19, 4) NOT NULL,
    freight numeric(19, 4) NOT NULL,
    carriertrackingnumber text,
    customerponumber text,
    orderdate timestamp NOT NULL,
    duedate timestamp NOT NULL,
    shipdate timestamp,
    PRIMARY KEY (salesordernumber, salesorderlinenumber)
);

CREATE TABLE factinternetsalesreason (
    salesordernumber text NOT NULL,
    salesorderlinenumber smallint NOT NULL,
    salesreasonkey integer NOT NULL REFERENCES dimsalesreason,
    PRIMARY KEY (salesordernumber, salesorderlinenumber, salesreasonkey),
    FOREIGN KEY (salesordernumber, salesorderlinenumber) REFERENCES factinternetsales
);

CREATE TABLE factsalesquota (
    salesquotakey integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    employeekey integer NOT NULL REFERENCES dimemployee,
    datekey integer NOT NULL REFERENCES dimdate,
    calendaryear smallint NOT NULL,
    calendarquarter smallint NOT NULL,
    salesamountquota numeric(19, 4) NOT NULL,
    date timestamp NOT NULL
);

CREATE TABLE factcurrencyrate (
    currencykey integer NOT NULL REFERENCES dimcurrency,
    datekey integer NOT NULL REFERENCES dimdate,
    averagerate double precision NOT NULL,
    endofdayrate double precision NOT NULL,
    date timestamp NOT NULL,
    PRIMARY KEY (currencykey, datekey)
);

CREATE TABLE dimaccount (
    accountkey integer PRIMARY KEY,
    parentaccountkey integer REFERENCES dimaccount,
    accountcodealternatekey integer,
    parentaccountcodealternatekey integer,
    accountdescription text,
    accounttype text,
    operator text,
    custommembers text,
    valuetype text,
    custommemberoptions text
);

CREATE TABLE dimorganization (
    organizationkey integer PRIMARY KEY,
    parentorganizationkey integer REFERENCES dimorganization,
    percentageofownership text,
    organizationname text NOT NULL,
    currencykey integer REFERENCES dimcurrency
);

CREATE TABLE dimdepartmentgroup (
    departmentgroupkey integer PRIMARY KEY,
    parentdepartmentgroupkey integer REFERENCES dimdepartmentgroup,
    departmentgroupname text NOT NULL
);

CREATE TABLE dimscenario (
    scenariokey integer PRIMARY KEY,
    scenarioname text NOT NULL
);

CREATE TABLE factfinance (
    financekey integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    datekey integer NOT NULL REFERENCES dimdate,
    organizationkey integer NOT NULL REFERENCES dimorganization,
    departmentgroupkey integer NOT NULL REFERENCES dimdepartmentgroup,
    scenariokey integer NOT NULL REFERENCES dimscenario,
    accountkey integer NOT NULL REFERENCES dimaccount,
    amount double precision NOT NULL,
    date timestamp NOT NULL
);

CREATE TABLE factcallcenter (
    factcallcenterid integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    datekey integer NOT NULL REFERENCES dimdate,
    wagetype text NOT NULL,
    shift text NOT NULL,
    leveloneoperators smallint NOT NULL,
    leveltwooperators smallint NOT NULL,
    totaloperators smallint NOT NULL,
    calls integer NOT NULL,
    automaticresponses integer NOT NULL,
    orders integer NOT NULL,
    issuesraised smallint NOT NULL,
    averagetimeperissue smallint NOT NULL,
    servicegrade double precision NOT NULL,
    date timestamp NOT NULL
);

CREATE TABLE factsurveyresponse (
    surveyresponsekey integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    datekey integer NOT NULL REFERENCES dimdate,
    customerkey integer NOT NULL REFERENCES dimcustomer,
    productcategorykey integer NOT NULL REFERENCES dimproductcategory,
    englishproductcategoryname text NOT NULL,
    productsubcategorykey integer NOT NULL REFERENCES dimproductsubcategory,
    englishproductsubcategoryname text NOT NULL,
    date timestamp NOT NULL
);

CREATE TABLE dimvendor (
    vendorkey integer PRIMARY KEY,
    vendorname text NOT NULL,
    creditrating smallint NOT NULL,
    preferredvendorstatus boolean NOT NULL,
    activeflag boolean NOT NULL
);

CREATE TABLE factworkorder (
    workorderkey integer PRIMARY KEY,
    productkey integer NOT NULL REFERENCES dimproduct,
    enddatekey integer REFERENCES dimdate,
    orderquantity integer NOT NULL,
    scrappedquantity integer NOT NULL,
    scrapreason text,
    hasrecordedsteps boolean NOT NULL,
    startdate timestamp NOT NULL,
    duedate timestamp NOT NULL,
    enddate timestamp
);

CREATE TABLE factpurchaseorder (
    purchaseorderkey integer NOT NULL,
    purchaseorderlinekey integer PRIMARY KEY,
    vendorkey integer NOT NULL REFERENCES dimvendor,
    productkey integer NOT NULL REFERENCES dimproduct,
    orderdatekey integer NOT NULL REFERENCES dimdate,
    orderquantity integer NOT NULL,
    unitprice numeric(19, 4) NOT NULL,
    purchaseamount numeric(19, 4) NOT NULL,
    receivedquantity numeric(8, 2) NOT NULL,
    rejectedquantity numeric(8, 2) NOT NULL,
    orderdate timestamp NOT NULL,
    duedate timestamp NOT NULL
);

CREATE TABLE factproductinventory (
    productkey integer NOT NULL REFERENCES dimproduct,
    datekey integer NOT NULL REFERENCES dimdate,
    unitsinstock integer NOT NULL,
    stockvalue numeric(19, 4) NOT NULL,
    date timestamp NOT NULL,
    PRIMARY KEY (productkey, datekey)
);
