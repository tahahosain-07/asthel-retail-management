WHENEVER SQLERROR EXIT SQL.SQLCODE ROLLBACK
SET SERVEROUTPUT ON
DECLARE
    PROCEDURE expect_error(statement_text VARCHAR2, expected_code NUMBER) IS
    BEGIN
        EXECUTE IMMEDIATE statement_text;
        RAISE_APPLICATION_ERROR(-20009, 'Expected failure did not occur');
    EXCEPTION WHEN OTHERS THEN
        IF SQLCODE <> expected_code THEN RAISE; END IF;
        DBMS_OUTPUT.PUT_LINE('Expected Oracle error ' || expected_code);
    END;
BEGIN
    expect_error('INSERT INTO categories SELECT * FROM categories WHERE ROWNUM = 1', -1);
    expect_error('INSERT INTO products VALUES (9999999999,9999999999,''BAD-FK'',''Invalid'',1,''Y'')', -2291);
    expect_error('UPDATE stock SET quantity = -1 WHERE ROWNUM = 1', -2290);
    expect_error('INSERT INTO customers VALUES (9999999999,NULL,''test@example.com'',NULL)', -1400);
    expect_error('INSERT INTO categories VALUES (9999999999,''Bad Department'',''Other'')', -2290);
END;
/
ROLLBACK;
