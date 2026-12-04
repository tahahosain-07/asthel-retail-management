WHENEVER OSERROR EXIT FAILURE ROLLBACK
WHENEVER SQLERROR EXIT SQL.SQLCODE ROLLBACK
SET DEFINE OFF
-- Oracle DDL commits implicitly. Abort before the first DDL statement if
-- this account already contains project objects from any installation.
DECLARE
    existing_objects NUMBER;
BEGIN
    IF USER IN ('SYS', 'SYSTEM') THEN
        RAISE_APPLICATION_ERROR(-20009, 'Install as the dedicated application schema owner');
    END IF;
    SELECT COUNT(*) INTO existing_objects FROM user_objects
    WHERE object_name IN (
        'CATEGORIES', 'PRODUCTS', 'EMPLOYEES', 'CUSTOMERS', 'STOCK', 'DISCOUNTS',
        'SALES', 'SALE_ITEMS', 'RETURNS', 'RETURN_LOG',
        'CATEGORIES_SEQ', 'PRODUCTS_SEQ', 'EMPLOYEES_SEQ', 'CUSTOMERS_SEQ',
        'DISCOUNTS_SEQ', 'SALES_SEQ', 'RETURNS_SEQ',
        'VW_DISCOUNTED_PRODUCTS', 'VW_SALE_TOTALS', 'VW_EMPLOYEE_SALES', 'VW_RETURN_DETAILS',
        'TRG_SALE_LIFECYCLE', 'TRG_SALE_STOCK', 'TRG_RETURN_LOG',
        'PRODUCTS_CATEGORY_IX', 'DISCOUNTS_PRODUCT_IX', 'SALES_CUSTOMER_IX',
        'SALES_EMPLOYEE_IX', 'SALES_DATE_IX', 'ITEM_PRODUCT_IX', 'RETURNS_ITEM_IX',
        'RETURN_LOG_ITEM_IX'
    );
    IF existing_objects > 0 THEN
        RAISE_APPLICATION_ERROR(-20009, 'Project objects already exist. Inspect this schema before installing');
    END IF;
END;
/
@@01_create_tables.sql
@@02_create_sequences.sql
@@03_create_indexes.sql
@@04_create_triggers.sql
@@06_create_views.sql
@@05_insert_sample_data.sql
@@10_verify_data.sql
COMMIT;
SET DEFINE ON
