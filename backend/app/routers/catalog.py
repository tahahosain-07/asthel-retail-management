from fastapi import APIRouter, HTTPException

from ..database import transaction
from ..repositories.sql import PRODUCTS, SALE_LIST, new_id, one, rows
from ..schemas.models import Category, Customer, Discount, Employee, Id, Product, Replenishment

router = APIRouter(tags=["Catalog and people"])


def save(cursor, table, data, item_id=None):
    values = data.model_dump()
    if values.get("email"):
        values["email"] = values["email"].lower()
    # Table and column names come from the fixed route and its Pydantic model.
    columns = list(values)
    if item_id is None:
        item_id = new_id(cursor, f"{table}_seq")
        fields = ", ".join(columns)
        binds = ", ".join(f":{column}" for column in columns)
        cursor.execute(f"INSERT INTO {table} (id, {fields}) VALUES (:id, {binds})", id=item_id, **values)
    else:
        fields = ", ".join(f"{column} = :{column}" for column in columns)
        cursor.execute(f"UPDATE {table} SET {fields} WHERE id = :id", id=item_id, **values)
        if not cursor.rowcount:
            raise HTTPException(404, "Record not found.")
    return {"id": item_id}


@router.get("/products")
def products():
    with transaction() as cursor:
        return rows(cursor, PRODUCTS + " ORDER BY p.name, p.id")


@router.post("/products", status_code=201)
def create_product(body: Product):
    with transaction() as cursor:
        result = save(cursor, "products", body)
        cursor.execute("INSERT INTO stock (product_id) VALUES (:id)", result)
        return result


@router.put("/products/{item_id}")
def update_product(item_id: Id, body: Product):
    with transaction() as cursor:
        return save(cursor, "products", body, item_id)


@router.get("/categories")
def categories():
    with transaction() as cursor:
        return rows(cursor, """
            SELECT c.id, c.name, c.department, COUNT(p.id) AS product_count
            FROM categories c LEFT JOIN products p ON p.category_id = c.id
            GROUP BY c.id, c.name, c.department ORDER BY c.name, c.id
        """)


@router.post("/categories", status_code=201)
def create_category(body: Category):
    with transaction() as cursor:
        return save(cursor, "categories", body)


@router.put("/categories/{item_id}")
def update_category(item_id: Id, body: Category):
    with transaction() as cursor:
        return save(cursor, "categories", body, item_id)


@router.get("/customers")
def customers():
    with transaction() as cursor:
        return rows(cursor, """
            SELECT c.id, c.name, c.email, c.phone, NVL(SUM(s.total),0) AS total_spent
            FROM customers c LEFT JOIN vw_sale_totals s ON s.customer_id = c.id
            GROUP BY c.id, c.name, c.email, c.phone ORDER BY c.name, c.id
        """)


@router.post("/customers", status_code=201)
def create_customer(body: Customer):
    with transaction() as cursor:
        return save(cursor, "customers", body)


@router.put("/customers/{item_id}")
def update_customer(item_id: Id, body: Customer):
    with transaction() as cursor:
        return save(cursor, "customers", body, item_id)


@router.get("/customers/{item_id}/sales")
def purchase_history(item_id: Id):
    with transaction() as cursor:
        if not one(cursor, "SELECT id FROM customers WHERE id = :id", id=item_id):
            raise HTTPException(404, "Customer not found.")
        return rows(cursor, SALE_LIST + " WHERE s.customer_id = :id ORDER BY s.sold_at DESC, s.id DESC", id=item_id)


@router.get("/employees")
def employees():
    with transaction() as cursor:
        return rows(cursor, """
            SELECT e.id, e.name, e.email, e.role, e.active, v.sales_total, v.sale_count
            FROM employees e JOIN vw_employee_sales v ON v.employee_id = e.id
            ORDER BY e.name, e.id
        """)


@router.post("/employees", status_code=201)
def create_employee(body: Employee):
    with transaction() as cursor:
        return save(cursor, "employees", body)


@router.put("/employees/{item_id}")
def update_employee(item_id: Id, body: Employee):
    with transaction() as cursor:
        return save(cursor, "employees", body, item_id)


@router.get("/inventory")
def inventory():
    with transaction() as cursor:
        return rows(cursor, PRODUCTS + " ORDER BY st.quantity, p.name, p.id")


@router.post("/inventory/{product_id}/replenish")
def replenish(product_id: Id, body: Replenishment):
    with transaction() as cursor:
        cursor.execute("UPDATE stock SET quantity = quantity + :quantity WHERE product_id = :id",
                       id=product_id, quantity=body.quantity)
        if not cursor.rowcount:
            raise HTTPException(404, "Stock record not found.")
        return one(cursor, "SELECT * FROM stock WHERE product_id = :id", id=product_id)


@router.get("/discounts")
def discounts():
    with transaction() as cursor:
        return rows(cursor, """
            SELECT d.id, d.product_id, p.name AS product, d.percentage, d.starts_on, d.ends_on, d.active,
                   CASE WHEN d.ends_on < TRUNC(SYSDATE) THEN 'Expired'
                        WHEN d.active = 'N' OR p.active = 'N' THEN 'Inactive'
                        WHEN d.starts_on > TRUNC(SYSDATE) THEN 'Scheduled'
                        WHEN v.discount_id IS NULL THEN 'Eligible'
                        ELSE 'Active' END AS status
            FROM discounts d JOIN products p ON p.id = d.product_id
            LEFT JOIN vw_discounted_products v ON v.discount_id = d.id
            ORDER BY d.starts_on DESC, d.id DESC
        """)


@router.post("/discounts", status_code=201)
def create_discount(body: Discount):
    with transaction() as cursor:
        return save(cursor, "discounts", body)


@router.put("/discounts/{item_id}")
def update_discount(item_id: Id, body: Discount):
    with transaction() as cursor:
        return save(cursor, "discounts", body, item_id)
