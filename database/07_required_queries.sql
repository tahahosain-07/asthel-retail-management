SET LINESIZE 180
SET PAGESIZE 60
WHENEVER SQLERROR EXIT SQL.SQLCODE ROLLBACK
PROMPT Currently discounted products
SELECT * FROM vw_discounted_products ORDER BY name, product_id;

PROMPT Employee sales totals
SELECT * FROM vw_employee_sales ORDER BY sales_total DESC, employee_id;

PROMPT Top three best-selling products
SELECT product_id, name, units_sold
FROM (
    SELECT p.id AS product_id, p.name, SUM(i.quantity) AS units_sold
    FROM products p JOIN sale_items i ON i.product_id = p.id
    JOIN sales s ON s.id = i.sale_id
    WHERE s.status = 'COMPLETED'
    GROUP BY p.id, p.name
    ORDER BY units_sold DESC, product_id
)
WHERE ROWNUM <= 3
ORDER BY units_sold DESC, product_id;

PROMPT Customers spending above $200 per visit
SELECT c.id AS customer_id, c.name, s.id AS sale_id, s.sold_at, s.total
FROM customers c JOIN vw_sale_totals s ON s.customer_id = c.id
WHERE s.total > 200
ORDER BY s.total DESC, s.id;

PROMPT Discounted products database view
SELECT * FROM vw_discounted_products ORDER BY product_id;

PROMPT Employee sales database view
SELECT * FROM vw_employee_sales ORDER BY employee_id;

PROMPT Return audit log
SELECT * FROM return_log ORDER BY returned_at DESC, return_id DESC;
