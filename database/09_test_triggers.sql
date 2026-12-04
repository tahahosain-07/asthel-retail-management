WHENEVER SQLERROR EXIT SQL.SQLCODE ROLLBACK
SET SERVEROUTPUT ON
DECLARE
    pid NUMBER;
    sid NUMBER;
    before_qty NUMBER;
    after_qty NUMBER;
    log_count NUMBER;
    rid NUMBER;
    last_customer NUMBER;
    last_employee NUMBER;
    PROCEDURE assert_equal(actual NUMBER, expected NUMBER, label VARCHAR2) IS
    BEGIN
        DBMS_OUTPUT.PUT_LINE(label || ': ' || actual || ' (expected ' || expected || ')');
        IF actual <> expected THEN RAISE_APPLICATION_ERROR(-20009, label); END IF;
    END;
BEGIN
    SELECT MIN(product_id) INTO pid FROM stock WHERE quantity >= 2;
    SELECT quantity INTO before_qty FROM stock WHERE product_id = pid;
    assert_equal(before_qty, before_qty, 'Original stock');
    SELECT MIN(id) INTO last_customer FROM customers;
    SELECT MIN(id) INTO last_employee FROM employees;
    SAVEPOINT before_test;
    SELECT sales_seq.NEXTVAL INTO sid FROM dual;
    INSERT INTO sales (id, customer_id, employee_id) VALUES (sid, last_customer, last_employee);
    BEGIN
        INSERT INTO sale_items VALUES (sid, pid, before_qty + 1, 12, 0);
        RAISE_APPLICATION_ERROR(-20009, 'Expected insufficient stock');
    EXCEPTION WHEN OTHERS THEN IF SQLCODE <> -20001 THEN RAISE; END IF;
    END;
    INSERT INTO sale_items VALUES (sid, pid, 2, 12, 0);
    UPDATE sales SET status = 'COMPLETED' WHERE id = sid;
    SELECT quantity INTO after_qty FROM stock WHERE product_id = pid;
    assert_equal(after_qty, before_qty - 2, 'Stock after sale');

    SELECT returns_seq.NEXTVAL INTO rid FROM dual;
    INSERT INTO returns (id, sale_id, product_id, quantity, reason, resellable)
    VALUES (rid, sid, pid, 1, 'Wrong size', 'Y');
    SELECT COUNT(*) INTO log_count FROM return_log
    WHERE return_id = rid AND sale_id = sid AND product_id = pid AND quantity = 1 AND reason = 'Wrong size';
    assert_equal(log_count, 1, 'Return trigger log count');
    SELECT quantity INTO after_qty FROM stock WHERE product_id = pid;
    assert_equal(after_qty, before_qty - 1, 'Stock after resellable return');

    BEGIN
        INSERT INTO returns (id, sale_id, product_id, quantity, reason, resellable)
        VALUES (returns_seq.NEXTVAL, sid, pid, 2, 'Damaged', 'N');
        RAISE_APPLICATION_ERROR(-20009, 'Expected excessive return rejection');
    EXCEPTION WHEN OTHERS THEN IF SQLCODE <> -20002 THEN RAISE; END IF;
    END;
    INSERT INTO returns (id, sale_id, product_id, quantity, reason, resellable)
    VALUES (returns_seq.NEXTVAL, sid, pid, 1, 'Damaged', 'N');
    SELECT quantity INTO after_qty FROM stock WHERE product_id = pid;
    assert_equal(after_qty, before_qty - 1, 'Stock after damaged return');

    ROLLBACK TO before_test;
    SELECT quantity INTO after_qty FROM stock WHERE product_id = pid;
    assert_equal(after_qty, before_qty, 'Stock after rollback');
    SELECT COUNT(*) INTO log_count FROM return_log WHERE return_id = rid;
    assert_equal(log_count, 0, 'Log count after rollback');
END;
/
ROLLBACK;
