-- DESTRUCTIVE. Run only in the dedicated coursework schema.
SET DEFINE ON
WHENEVER SQLERROR EXIT SQL.SQLCODE ROLLBACK
ACCEPT confirmation CHAR PROMPT 'Type RESET to drop retail tables and their data: '
BEGIN
    IF UPPER('&confirmation') <> 'RESET' OR USER <> 'RETAIL_APP' THEN
        RAISE_APPLICATION_ERROR(-20009, 'Reset requires confirmation and the RETAIL_APP schema');
    END IF;
    FOR obj IN (SELECT object_name, object_type FROM user_objects
                WHERE (object_type = 'VIEW' AND object_name IN
                      ('VW_DISCOUNTED_PRODUCTS','VW_SALE_TOTALS','VW_EMPLOYEE_SALES','VW_RETURN_DETAILS'))
                   OR (object_type = 'TABLE' AND object_name IN
                      ('CATEGORIES','PRODUCTS','CUSTOMERS','EMPLOYEES','STOCK','DISCOUNTS','SALES','SALE_ITEMS','RETURNS','RETURN_LOG'))
                   OR (object_type = 'SEQUENCE' AND object_name IN
                      ('CATEGORIES_SEQ','PRODUCTS_SEQ','CUSTOMERS_SEQ','EMPLOYEES_SEQ','DISCOUNTS_SEQ','SALES_SEQ','RETURNS_SEQ'))
                ORDER BY DECODE(object_type, 'VIEW', 1, 'TABLE', 2, 3)) LOOP
        IF obj.object_type = 'TABLE' THEN
            EXECUTE IMMEDIATE 'DROP TABLE ' || obj.object_name || ' CASCADE CONSTRAINTS PURGE';
        ELSE
            EXECUTE IMMEDIATE 'DROP ' || obj.object_type || ' ' || obj.object_name;
        END IF;
    END LOOP;
END;
/
