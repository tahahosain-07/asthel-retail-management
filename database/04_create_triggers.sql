CREATE OR REPLACE TRIGGER trg_sale_lifecycle
BEFORE INSERT OR UPDATE OR DELETE ON sales
FOR EACH ROW
DECLARE
    item_count NUMBER;
BEGIN
    IF INSERTING THEN
        IF :NEW.status <> 'OPEN' THEN
            RAISE_APPLICATION_ERROR(-20004, 'Start a sale in the open state');
        END IF;
    ELSIF DELETING OR :OLD.status = 'COMPLETED' THEN
        RAISE_APPLICATION_ERROR(-20004, 'Sales cannot be edited or deleted');
    ELSE
        IF :NEW.status <> 'COMPLETED' OR :NEW.id <> :OLD.id
           OR :NEW.employee_id <> :OLD.employee_id OR :NEW.customer_id <> :OLD.customer_id
           OR :NEW.sold_at <> :OLD.sold_at THEN
            RAISE_APPLICATION_ERROR(-20004, 'Only sale completion is supported');
        END IF;
        SELECT COUNT(*) INTO item_count FROM sale_items WHERE sale_id = :OLD.id;
        IF item_count = 0 THEN
            RAISE_APPLICATION_ERROR(-20004, 'A completed sale requires an item');
        END IF;
    END IF;
END;
/
SHOW ERRORS

CREATE OR REPLACE TRIGGER trg_sale_stock
AFTER INSERT OR UPDATE OR DELETE ON sale_items
FOR EACH ROW
DECLARE
    sale_status sales.status%TYPE;
BEGIN
    IF NOT INSERTING THEN
        RAISE_APPLICATION_ERROR(-20004, 'Sale items are immutable');
    END IF;

    SELECT status INTO sale_status FROM sales WHERE id = :NEW.sale_id FOR UPDATE;
    IF sale_status <> 'OPEN' THEN
        RAISE_APPLICATION_ERROR(-20004, 'Sale is already completed');
    END IF;

    -- Conditional update acquires the stock row lock and rechecks availability.
    UPDATE stock SET quantity = quantity - :NEW.quantity
    WHERE product_id = :NEW.product_id AND quantity >= :NEW.quantity;
    IF SQL%ROWCOUNT = 0 THEN
        RAISE_APPLICATION_ERROR(-20001, 'Insufficient stock');
    END IF;
END;
/
SHOW ERRORS

CREATE OR REPLACE TRIGGER trg_return_log
AFTER INSERT OR UPDATE OR DELETE ON returns
FOR EACH ROW
DECLARE
    purchased NUMBER;
    previously_returned NUMBER;
    sale_status sales.status%TYPE;
BEGIN
    IF NOT INSERTING THEN
        RAISE_APPLICATION_ERROR(-20004, 'Returns are immutable');
    END IF;

    -- The original line serializes returns for this product on this sale.
    SELECT quantity INTO purchased FROM sale_items
    WHERE sale_id = :NEW.sale_id AND product_id = :NEW.product_id FOR UPDATE;
    SELECT status INTO sale_status FROM sales WHERE id = :NEW.sale_id;
    IF sale_status <> 'COMPLETED' THEN
        RAISE_APPLICATION_ERROR(-20004, 'Return requires a completed sale');
    END IF;

    -- Read the audit table to avoid querying the mutating returns table.
    SELECT NVL(SUM(quantity), 0) INTO previously_returned FROM return_log
    WHERE sale_id = :NEW.sale_id AND product_id = :NEW.product_id;
    IF previously_returned + :NEW.quantity > purchased THEN
        RAISE_APPLICATION_ERROR(-20002, 'Return exceeds the quantity purchased');
    END IF;

    INSERT INTO return_log (return_id, sale_id, product_id, quantity, reason, returned_at)
    VALUES (:NEW.id, :NEW.sale_id, :NEW.product_id, :NEW.quantity, :NEW.reason, :NEW.returned_at);

    IF :NEW.resellable = 'Y' THEN
        UPDATE stock SET quantity = quantity + :NEW.quantity WHERE product_id = :NEW.product_id;
        IF SQL%ROWCOUNT = 0 THEN
            RAISE_APPLICATION_ERROR(-20003, 'Missing stock row');
        END IF;
    END IF;
END;
/
SHOW ERRORS

DECLARE
    invalid_count NUMBER;
BEGIN
    SELECT COUNT(*) INTO invalid_count FROM user_objects
    WHERE object_type = 'TRIGGER' AND status <> 'VALID'
    AND object_name IN ('TRG_SALE_LIFECYCLE','TRG_SALE_STOCK','TRG_RETURN_LOG');
    IF invalid_count > 0 THEN
        RAISE_APPLICATION_ERROR(-20009, 'Trigger compilation failed');
    END IF;
END;
/
