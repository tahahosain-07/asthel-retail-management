import json
from pathlib import Path


def rows(cursor, statement, **params):
    cursor.execute(statement, params)
    columns = [column[0].lower() for column in cursor.description]
    return [dict(zip(columns, values)) for values in cursor]


def one(cursor, statement, **params):
    result = rows(cursor, statement, **params)
    return result[0] if result else None


def new_id(cursor, sequence):
    # Sequence identifiers are chosen only by application code.
    cursor.execute(f"SELECT {sequence}.NEXTVAL FROM dual")
    return int(cursor.fetchone()[0])


REPORTS = json.loads(Path(__file__).with_name("reports.json").read_text(encoding="utf-8"))

PRODUCTS = """
SELECT p.id, p.name, p.sku, p.category_id, c.name AS category, c.department,
       p.price, p.active, st.quantity, st.reorder_level,
       NVL(d.percentage, 0) AS discount_pct, NVL(d.discounted_price, p.price) AS unit_total
FROM products p JOIN categories c ON c.id = p.category_id
JOIN stock st ON st.product_id = p.id
LEFT JOIN vw_discounted_products d ON d.product_id = p.id
"""
SALE_LIST = """
SELECT s.id, s.sold_at, s.customer_id, s.employee_id, s.subtotal, s.total,
       c.name AS customer, e.name AS employee
FROM vw_sale_totals s JOIN customers c ON c.id = s.customer_id
JOIN employees e ON e.id = s.employee_id
"""
SALE_ITEMS = """
SELECT i.product_id, p.sku, p.name, i.quantity, i.unit_price, i.discount_pct,
       ROUND(i.unit_price * (1 - i.discount_pct / 100), 2) AS unit_total,
       i.quantity * ROUND(i.unit_price * (1 - i.discount_pct / 100), 2) AS total,
       NVL(r.returned, 0) AS returned
FROM sale_items i JOIN products p ON p.id = i.product_id
LEFT JOIN (
    SELECT sale_id, product_id, SUM(quantity) AS returned
    FROM returns WHERE sale_id = :id GROUP BY sale_id, product_id
) r ON r.sale_id = i.sale_id AND r.product_id = i.product_id
WHERE i.sale_id = :id ORDER BY i.product_id
"""
DASHBOARD = """
SELECT (SELECT NVL(SUM(total),0) FROM vw_sale_totals)
           - (SELECT NVL(SUM(refund),0) FROM vw_return_details) AS revenue,
       (SELECT COUNT(*) FROM products) AS products,
       (SELECT COUNT(*) FROM customers) AS customers,
       (SELECT COUNT(*) FROM employees) AS employees,
       (SELECT COUNT(*) FROM vw_sale_totals WHERE sold_at >= TRUNC(SYSDATE)
          AND sold_at < TRUNC(SYSDATE) + 1) AS today_sales,
       (SELECT COUNT(*) FROM stock WHERE quantity <= reorder_level) AS low_stock,
       (SELECT COUNT(*) FROM vw_discounted_products) AS active_discounts,
       (SELECT COUNT(*) FROM returns) AS returns
FROM dual
"""
TREND = """
SELECT TO_CHAR(days.day, 'YYYY-MM-DD') AS day, NVL(t.revenue, 0) AS revenue
FROM (SELECT TRUNC(SYSDATE) - 14 + LEVEL AS day FROM dual CONNECT BY LEVEL <= 14) days
LEFT JOIN (
    SELECT TRUNC(sold_at) AS day, SUM(total) AS revenue
    FROM vw_sale_totals WHERE sold_at >= TRUNC(SYSDATE) - 13
    GROUP BY TRUNC(sold_at)
) t ON t.day = days.day ORDER BY days.day
"""
CATEGORY_SALES = """
SELECT c.department, SUM(i.quantity * ROUND(i.unit_price * (1 - i.discount_pct / 100), 2)) AS revenue
FROM categories c JOIN products p ON p.category_id = c.id
JOIN sale_items i ON i.product_id = p.id JOIN sales s ON s.id = i.sale_id
WHERE s.status = 'COMPLETED'
GROUP BY c.department ORDER BY c.department
"""
