CREATE VIEW vw_discounted_products AS
SELECT product_id, sku, name, price, discount_id, percentage, starts_on, ends_on,
       ROUND(price * (1 - percentage / 100), 2) AS discounted_price
FROM (
    SELECT p.id AS product_id, p.sku, p.name, p.price, d.id AS discount_id,
           d.percentage, d.starts_on, d.ends_on,
           ROW_NUMBER() OVER (
               PARTITION BY p.id ORDER BY d.percentage DESC, d.id
           ) AS discount_rank
    FROM products p JOIN discounts d ON d.product_id = p.id
    WHERE p.active = 'Y' AND d.active = 'Y'
      AND TRUNC(SYSDATE) BETWEEN d.starts_on AND d.ends_on
)
WHERE discount_rank = 1;

CREATE VIEW vw_sale_totals AS
SELECT s.id, s.customer_id, s.employee_id, s.sold_at,
       SUM(i.quantity * i.unit_price) AS subtotal,
       SUM(i.quantity * ROUND(i.unit_price * (1 - i.discount_pct / 100), 2)) AS total
FROM sales s JOIN sale_items i ON i.sale_id = s.id
WHERE s.status = 'COMPLETED'
GROUP BY s.id, s.customer_id, s.employee_id, s.sold_at;

CREATE VIEW vw_employee_sales AS
SELECT e.id AS employee_id, e.name, COUNT(s.id) AS sale_count,
       NVL(SUM(s.total), 0) AS sales_total
FROM employees e LEFT JOIN vw_sale_totals s ON s.employee_id = e.id
GROUP BY e.id, e.name;

CREATE VIEW vw_return_details AS
SELECT r.id, r.sale_id, r.product_id, p.name AS product, r.quantity, r.reason,
       r.resellable, r.returned_at,
       r.quantity * ROUND(i.unit_price * (1 - i.discount_pct / 100), 2) AS refund
FROM returns r JOIN sale_items i ON i.sale_id = r.sale_id AND i.product_id = r.product_id
JOIN products p ON p.id = r.product_id;
