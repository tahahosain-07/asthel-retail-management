WHENEVER SQLERROR EXIT SQL.SQLCODE ROLLBACK
SELECT object_type, object_name, status FROM user_objects
WHERE (object_type = 'SEQUENCE' AND object_name IN (
    'CATEGORIES_SEQ', 'PRODUCTS_SEQ', 'EMPLOYEES_SEQ', 'CUSTOMERS_SEQ',
    'DISCOUNTS_SEQ', 'SALES_SEQ', 'RETURNS_SEQ'))
   OR (object_type = 'VIEW' AND object_name IN (
    'VW_DISCOUNTED_PRODUCTS', 'VW_EMPLOYEE_SALES', 'VW_SALE_TOTALS', 'VW_RETURN_DETAILS'))
ORDER BY object_type, object_name;

SELECT t.trigger_name, t.status AS enabled_status, o.status AS compile_status
FROM user_triggers t JOIN user_objects o ON o.object_name = t.trigger_name
WHERE o.object_type = 'TRIGGER'
  AND t.trigger_name IN ('TRG_SALE_LIFECYCLE', 'TRG_SALE_STOCK', 'TRG_RETURN_LOG')
ORDER BY t.trigger_name;

DECLARE
    valid_objects NUMBER;
    enabled_triggers NUMBER;
BEGIN
    SELECT COUNT(*) INTO valid_objects FROM user_objects
    WHERE status = 'VALID' AND (
       (object_type = 'SEQUENCE' AND object_name IN (
        'CATEGORIES_SEQ', 'PRODUCTS_SEQ', 'EMPLOYEES_SEQ', 'CUSTOMERS_SEQ',
        'DISCOUNTS_SEQ', 'SALES_SEQ', 'RETURNS_SEQ'))
       OR (object_type = 'VIEW' AND object_name IN (
        'VW_DISCOUNTED_PRODUCTS', 'VW_EMPLOYEE_SALES', 'VW_SALE_TOTALS', 'VW_RETURN_DETAILS'))
       OR (object_type = 'TRIGGER' AND object_name IN (
        'TRG_SALE_LIFECYCLE', 'TRG_SALE_STOCK', 'TRG_RETURN_LOG'))
    );
    SELECT COUNT(*) INTO enabled_triggers FROM user_triggers
    WHERE status = 'ENABLED'
      AND trigger_name IN ('TRG_SALE_LIFECYCLE', 'TRG_SALE_STOCK', 'TRG_RETURN_LOG');
    IF valid_objects <> 14 OR enabled_triggers <> 3 THEN
        RAISE_APPLICATION_ERROR(-20009, 'Required sequences, views, or triggers are missing, invalid, or disabled');
    END IF;
END;
/

SELECT 'categories' AS table_name, COUNT(*) AS records FROM categories
UNION ALL SELECT 'products' AS table_name, COUNT(*) AS records FROM products
UNION ALL SELECT 'employees' AS table_name, COUNT(*) AS records FROM employees
UNION ALL SELECT 'customers' AS table_name, COUNT(*) AS records FROM customers
UNION ALL SELECT 'stock' AS table_name, COUNT(*) AS records FROM stock
UNION ALL SELECT 'discounts' AS table_name, COUNT(*) AS records FROM discounts
UNION ALL SELECT 'sales' AS table_name, COUNT(*) AS records FROM sales
UNION ALL SELECT 'sale_items' AS table_name, COUNT(*) AS records FROM sale_items
UNION ALL SELECT 'returns' AS table_name, COUNT(*) AS records FROM returns
UNION ALL SELECT 'return_log' AS table_name, COUNT(*) AS records FROM return_log;
DECLARE
    underfilled NUMBER;
BEGIN
    SELECT COUNT(*) INTO underfilled FROM (
        SELECT COUNT(*) AS records FROM categories
        UNION ALL SELECT COUNT(*) AS records FROM products
        UNION ALL SELECT COUNT(*) AS records FROM employees
        UNION ALL SELECT COUNT(*) AS records FROM customers
        UNION ALL SELECT COUNT(*) AS records FROM stock
        UNION ALL SELECT COUNT(*) AS records FROM discounts
        UNION ALL SELECT COUNT(*) AS records FROM sales
        UNION ALL SELECT COUNT(*) AS records FROM sale_items
        UNION ALL SELECT COUNT(*) AS records FROM returns
        UNION ALL SELECT COUNT(*) AS records FROM return_log
    ) WHERE records < 20;
    IF underfilled > 0 THEN
        RAISE_APPLICATION_ERROR(-20009, 'Every project table must contain at least 20 records');
    END IF;
END;
/
