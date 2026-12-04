-- Run once in a newly installed schema. Demo people and contact details are fictional.
DECLARE
    category_id_value NUMBER;
    product_id_value NUMBER;
    customer_id_value NUMBER;
    employee_id_value NUMBER;
    sale_id_value NUMBER;
    first_product NUMBER;
    second_product NUMBER;
    first_qty NUMBER;
    TYPE id_list IS TABLE OF NUMBER INDEX BY BINARY_INTEGER;
    product_ids id_list;
    customer_ids id_list;
    employee_ids id_list;

    PROCEDURE add_catalog(category_name VARCHAR2, department_name VARCHAR2,
                          product_name VARCHAR2, base_price NUMBER, idx NUMBER) IS
    BEGIN
        SELECT categories_seq.NEXTVAL INTO category_id_value FROM dual;
        INSERT INTO categories VALUES (category_id_value, category_name, department_name);
        SELECT products_seq.NEXTVAL INTO product_id_value FROM dual;
        INSERT INTO products VALUES (product_id_value, category_id_value,
            'RT-' || TO_CHAR(idx, 'FM000'), product_name, base_price, 'Y');
        product_ids(idx) := product_id_value;
        INSERT INTO stock VALUES (product_id_value, CASE WHEN idx = 13 THEN 7 WHEN idx = 18 THEN 10 ELSE 40 + idx END, 8);
        INSERT INTO discounts VALUES (discounts_seq.NEXTVAL, product_id_value,
            5 + MOD(idx, 5) * 5, TRUNC(SYSDATE) - 45,
            TRUNC(SYSDATE) + CASE WHEN MOD(idx, 2) = 0 THEN 30 ELSE -30 END,
            CASE WHEN idx = 20 THEN 'N' ELSE 'Y' END);
    END;

    PROCEDURE add_people(employee_name VARCHAR2, customer_name VARCHAR2, idx NUMBER) IS
    BEGIN
        SELECT employees_seq.NEXTVAL INTO employee_id_value FROM dual;
        SELECT customers_seq.NEXTVAL INTO customer_id_value FROM dual;
        INSERT INTO employees VALUES (employee_id_value, employee_name,
            'staff' || idx || '@example.com', CASE WHEN MOD(idx, 5) = 0 THEN 'Supervisor' ELSE 'Sales associate' END, 'Y');
        INSERT INTO customers VALUES (customer_id_value, customer_name,
            'member' || idx || '@example.com', '202-555-' || TO_CHAR(100 + idx, 'FM0000'));
        employee_ids(idx) := employee_id_value;
        customer_ids(idx) := customer_id_value;
    END;

    PROCEDURE add_line(sale_key NUMBER, product_key NUMBER, units NUMBER, purchase_date DATE) IS
        base_price products.price%TYPE;
        offer NUMBER;
    BEGIN
        SELECT p.price, NVL(MAX(d.percentage), 0) INTO base_price, offer
        FROM products p LEFT JOIN discounts d ON d.product_id = p.id AND d.active = 'Y'
            AND TRUNC(purchase_date) BETWEEN d.starts_on AND d.ends_on
        WHERE p.id = product_key GROUP BY p.price;
        INSERT INTO sale_items VALUES (sale_key, product_key, units, base_price, offer);
    END;
BEGIN
    add_catalog('Tops', 'Clothing', 'Cotton Oxford Shirt', 48, 1);
    add_catalog('Knitwear', 'Clothing', 'Merino Crewneck', 85, 2);
    add_catalog('Denim', 'Clothing', 'Straight Fit Jeans', 72, 3);
    add_catalog('Outerwear', 'Clothing', 'Wool Herringbone Coat', 245, 4);
    add_catalog('Activewear', 'Clothing', 'Training Joggers', 44, 5);
    add_catalog('Dresses', 'Clothing', 'Linen Wrap Dress', 98, 6);
    add_catalog('Sleepwear', 'Clothing', 'Cotton Pajama Set', 56, 7);
    add_catalog('Bags', 'Accessories', 'Canvas Weekend Bag', 94, 8);
    add_catalog('Jewelry', 'Accessories', 'Silver Hoop Earrings', 38, 9);
    add_catalog('Watches', 'Accessories', 'Field Watch', 188, 10);
    add_catalog('Belts', 'Accessories', 'Leather Dress Belt', 39, 11);
    add_catalog('Eyewear', 'Accessories', 'Polarized Sunglasses', 62, 12);
    add_catalog('Headwear', 'Accessories', 'Corduroy Cap', 26, 13);
    add_catalog('Scarves', 'Accessories', 'Wool Blend Scarf', 35, 14);
    add_catalog('Cookware', 'Household', 'Cast Iron Dutch Oven', 129, 15);
    add_catalog('Drinkware', 'Household', 'Stoneware Mug Set', 32, 16);
    add_catalog('Bedding', 'Household', 'Linen Duvet Cover', 149, 17);
    add_catalog('Bath', 'Household', 'Turkish Towel Set', 47, 18);
    add_catalog('Storage', 'Household', 'Stackable Storage Bins', 29, 19);
    add_catalog('Lighting', 'Household', 'Ceramic Table Lamp', 89, 20);
    add_people('Aisha Rahman', 'Emma Collins', 1);
    add_people('Noah Chen', 'Samira Akter', 2);
    add_people('Maya Patel', 'Jasper Reed', 3);
    add_people('Leo Santos', 'Lina Chowdhury', 4);
    add_people('Olivia Brooks', 'Adam Brooks', 5);
    add_people('Omar Khan', 'Sara Haque', 6);
    add_people('Grace Park', 'Mateo Cruz', 7);
    add_people('Sofia Diaz', 'Tara Sen', 8);
    add_people('Amir Ali', 'Alex Kim', 9);
    add_people('Nina Das', 'Hana Sato', 10);
    add_people('Hugo Martin', 'Tessa Moore', 11);
    add_people('Ella Wilson', 'Dana Ahmed', 12);
    add_people('Arjun Roy', 'Mira Hassan', 13);
    add_people('Ruby Evans', 'Evan Singh', 14);
    add_people('Zara Islam', 'Ivy Allen', 15);
    add_people('Liam Brown', 'Jude Baker', 16);
    add_people('Eva Lopez', 'Ava Taylor', 17);
    add_people('Ishan Bose', 'Jack Hall', 18);
    add_people('Mila Green', 'Alina Shah', 19);
    add_people('Rafi Ahmed', 'Rohan Dutta', 20);
    FOR idx IN 1..40 LOOP
        first_product := product_ids(MOD(idx - 1, 20) + 1);
        second_product := product_ids(MOD(idx + 5, 20) + 1);
        first_qty := CASE WHEN MOD(idx, 20) IN (4, 10, 15) THEN 3 ELSE 2 END;
        SELECT sales_seq.NEXTVAL INTO sale_id_value FROM dual;
        INSERT INTO sales (id, customer_id, employee_id, sold_at)
        VALUES (sale_id_value, customer_ids(MOD(idx - 1, 20) + 1),
                employee_ids(MOD(idx - 1, 19) + 1), SYSDATE - FLOOR((40 - idx) * 0.65));

        add_line(sale_id_value, first_product, first_qty, SYSDATE - FLOOR((40 - idx) * 0.65));
        add_line(sale_id_value, second_product, 1, SYSDATE - FLOOR((40 - idx) * 0.65));
        UPDATE sales SET status = 'COMPLETED' WHERE id = sale_id_value;

        IF idx <= 24 THEN
            INSERT INTO returns (id, sale_id, product_id, quantity, reason, resellable)
            VALUES (returns_seq.NEXTVAL, sale_id_value, first_product, 1,
                CASE MOD(idx, 3) WHEN 0 THEN 'Changed mind' WHEN 1 THEN 'Wrong size' ELSE 'Damaged' END,
                CASE WHEN MOD(idx, 3) = 2 THEN 'N' ELSE 'Y' END);
        END IF;
    END LOOP;
END;
/
