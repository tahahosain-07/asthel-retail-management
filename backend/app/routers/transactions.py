from fastapi import APIRouter, HTTPException, Query

from ..database import transaction
from ..repositories.sql import REPORTS, SALE_LIST, new_id, one, rows
from ..schemas.models import Checkout, Id, ReturnInput
from ..services.sales import checkout, receipt

router = APIRouter(tags=["Sales and returns"])


@router.get("/sales")
def sales(q: str = Query(default="", max_length=100)):
    with transaction() as cursor:
        return rows(cursor, """
            SELECT * FROM (
        """ + SALE_LIST + """
                WHERE INSTR(LOWER(c.name), LOWER(:search)) > 0
                   OR TO_CHAR(s.id) = :search OR :search IS NULL
                ORDER BY s.sold_at DESC, s.id DESC
            ) WHERE ROWNUM <= 100 ORDER BY sold_at DESC, id DESC
        """, search=q.strip())


@router.get("/sales/{sale_id}")
def sale(sale_id: Id):
    with transaction() as cursor:
        return receipt(cursor, sale_id)


@router.post("/sales", status_code=201)
def create_sale(body: Checkout):
    with transaction() as cursor:
        return checkout(cursor, body)


@router.get("/returns")
def returns():
    with transaction() as cursor:
        return rows(cursor, "SELECT * FROM vw_return_details ORDER BY returned_at DESC, id DESC")


@router.get("/returns/logs")
def logs():
    with transaction() as cursor:
        return rows(cursor, REPORTS["return-logs"]["sql"])


@router.post("/returns", status_code=201)
def create_return(body: ReturnInput):
    with transaction() as cursor:
        original = one(cursor, """
            SELECT i.sale_id FROM sale_items i JOIN sales s ON s.id = i.sale_id
            WHERE i.sale_id = :sale_id AND i.product_id = :product_id AND s.status = 'COMPLETED'
        """, sale_id=body.sale_id, product_id=body.product_id)
        if original is None:
            raise HTTPException(404, "Completed sale item not found.")
        return_id = new_id(cursor, "returns_seq")
        cursor.execute("""
            INSERT INTO returns (id, sale_id, product_id, quantity, reason, resellable)
            VALUES (:id, :sale_id, :product_id, :quantity, :reason, :resellable)
        """, id=return_id, **body.model_dump())
        return one(cursor, "SELECT * FROM vw_return_details WHERE id = :id", id=return_id)
