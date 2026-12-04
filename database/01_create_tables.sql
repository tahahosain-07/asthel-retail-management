CREATE TABLE categories (
    id NUMBER(10) PRIMARY KEY,
    name VARCHAR2(80 CHAR) NOT NULL UNIQUE,
    department VARCHAR2(20 CHAR) NOT NULL CHECK (department IN ('Clothing','Accessories','Household'))
);

CREATE TABLE products (
    id NUMBER(10) PRIMARY KEY,
    category_id NUMBER(10) NOT NULL REFERENCES categories(id),
    sku VARCHAR2(30 CHAR) NOT NULL UNIQUE,
    name VARCHAR2(100 CHAR) NOT NULL,
    price NUMBER(10,2) NOT NULL CHECK (price > 0),
    active CHAR(1) DEFAULT 'Y' NOT NULL CHECK (active IN ('Y','N'))
);

CREATE TABLE employees (
    id NUMBER(10) PRIMARY KEY,
    name VARCHAR2(100 CHAR) NOT NULL,
    email VARCHAR2(150 CHAR) NOT NULL UNIQUE,
    role VARCHAR2(60 CHAR) NOT NULL,
    active CHAR(1) DEFAULT 'Y' NOT NULL CHECK (active IN ('Y','N'))
);

CREATE TABLE customers (
    id NUMBER(10) PRIMARY KEY,
    name VARCHAR2(100 CHAR) NOT NULL,
    email VARCHAR2(150 CHAR) NOT NULL UNIQUE,
    phone VARCHAR2(30 CHAR)
);

CREATE TABLE stock (
    product_id NUMBER(10) PRIMARY KEY REFERENCES products(id),
    quantity NUMBER(9) DEFAULT 0 NOT NULL CHECK (quantity >= 0),
    reorder_level NUMBER(9) DEFAULT 5 NOT NULL CHECK (reorder_level >= 0)
);

CREATE TABLE discounts (
    id NUMBER(10) PRIMARY KEY,
    product_id NUMBER(10) NOT NULL REFERENCES products(id),
    percentage NUMBER(5,2) NOT NULL CHECK (percentage > 0 AND percentage <= 100),
    starts_on DATE NOT NULL,
    ends_on DATE NOT NULL,
    active CHAR(1) DEFAULT 'Y' NOT NULL CHECK (active IN ('Y','N')),
    CONSTRAINT discount_dates_ck CHECK (ends_on >= starts_on)
);

CREATE TABLE sales (
    id NUMBER(10) PRIMARY KEY,
    customer_id NUMBER(10) NOT NULL REFERENCES customers(id),
    employee_id NUMBER(10) NOT NULL REFERENCES employees(id),
    sold_at DATE DEFAULT SYSDATE NOT NULL,
    status VARCHAR2(10 CHAR) DEFAULT 'OPEN' NOT NULL CHECK (status IN ('OPEN','COMPLETED'))
);

CREATE TABLE sale_items (
    sale_id NUMBER(10) REFERENCES sales(id),
    product_id NUMBER(10) REFERENCES products(id),
    quantity NUMBER(9) NOT NULL CHECK (quantity > 0),
    unit_price NUMBER(10,2) NOT NULL CHECK (unit_price > 0),
    discount_pct NUMBER(5,2) DEFAULT 0 NOT NULL CHECK (discount_pct BETWEEN 0 AND 100),
    CONSTRAINT sale_items_pk PRIMARY KEY (sale_id, product_id)
);

CREATE TABLE returns (
    id NUMBER(10) PRIMARY KEY,
    sale_id NUMBER(10) NOT NULL,
    product_id NUMBER(10) NOT NULL,
    quantity NUMBER(9) NOT NULL CHECK (quantity > 0),
    reason VARCHAR2(100 CHAR) NOT NULL,
    resellable CHAR(1) NOT NULL CHECK (resellable IN ('Y','N')),
    returned_at TIMESTAMP DEFAULT SYSTIMESTAMP NOT NULL,
    CONSTRAINT return_item_fk FOREIGN KEY (sale_id, product_id) REFERENCES sale_items(sale_id, product_id)
);

CREATE TABLE return_log (
    return_id NUMBER(10) PRIMARY KEY REFERENCES returns(id),
    sale_id NUMBER(10) NOT NULL,
    product_id NUMBER(10) NOT NULL,
    quantity NUMBER(9) NOT NULL,
    reason VARCHAR2(100 CHAR) NOT NULL,
    returned_at TIMESTAMP NOT NULL,
    CONSTRAINT log_item_fk FOREIGN KEY (sale_id, product_id) REFERENCES sale_items(sale_id, product_id)
);
