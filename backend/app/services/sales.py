from decimal import Decimal, ROUND_HALF_UP

from fastapi import HTTPException

from ..repositories.sql import SALE_ITEMS, SALE_LIST, new_id, one, rows


def unit_total(price: Decimal, percentage: Decimal) -> Decimal:
    return (price * (1 - percentage / 100)).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)


def receipt(cursor, sale_id: int):
    sale = one(cursor, SALE_LIST + " WHERE s.id = :id", id=sale_id)
    if sale is None:
        raise HTTPException(404, "Completed sale not found.")
    sale["items"] = rows(cursor, SALE_ITEMS, id=sale_id)
    sale["discount"] = sale["subtotal"] - sale["total"]
    return sale


def checkout(cursor, order):
    employee = one(cursor, "SELECT active FROM employees WHERE id = :id FOR UPDATE", id=order.employee_id)
    if not employee or employee["active"] != "Y":
        raise HTTPException(422, "Select an active employee.")
    if not one(cursor, "SELECT id FROM customers WHERE id = :id", id=order.customer_id):
        raise HTTPException(422, "Select an existing customer.")

    sale_id = new_id(cursor, "sales_seq")
    cursor.execute(
        "INSERT INTO sales (id, customer_id, employee_id) VALUES (:id, :customer, :employee)",
        id=sale_id, customer=order.customer_id, employee=order.employee_id,
    )
    # One statement reads the price book consistently for all checkout items.
    binds = {f"p{index}": item.product_id for index, item in enumerate(order.items)}
    placeholders = ", ".join(f":{key}" for key in binds)
    prices = rows(cursor, f"""
        SELECT p.id, p.price, NVL(d.percentage, 0) AS discount_pct
        FROM products p LEFT JOIN vw_discounted_products d ON d.product_id = p.id
        WHERE p.active = 'Y' AND p.id IN ({placeholders})
    """, **binds)
    by_id = {int(product["id"]): product for product in prices}

    # Deterministic lock ordering for carts containing overlapping products.
    for item in sorted(order.items, key=lambda row: row.product_id):
        product = by_id.get(item.product_id)
        if product is None:
            raise HTTPException(409, f"Product {item.product_id} is unavailable.")
        cursor.execute("""
            INSERT INTO sale_items (sale_id, product_id, quantity, unit_price, discount_pct)
            VALUES (:sale_id, :product_id, :quantity, :price, :discount)
        """, sale_id=sale_id, product_id=item.product_id, quantity=item.quantity,
            price=product["price"], discount=product["discount_pct"])
    cursor.execute("UPDATE sales SET status = 'COMPLETED' WHERE id = :id", id=sale_id)
    return receipt(cursor, sale_id)
