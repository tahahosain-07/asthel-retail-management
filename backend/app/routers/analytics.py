from fastapi import APIRouter, HTTPException

from ..database import transaction
from ..repositories.sql import CATEGORY_SALES, DASHBOARD, PRODUCTS, REPORTS, SALE_LIST, TREND, one, rows

router = APIRouter(tags=["Dashboard and reports"])


@router.get("/dashboard")
def dashboard():
    with transaction() as cursor:
        return {
            "metrics": one(cursor, DASHBOARD),
            "trend": rows(cursor, TREND),
            "departments": rows(cursor, CATEGORY_SALES),
            "top_products": rows(cursor, REPORTS["top-products"]["sql"]),
            "recent": rows(cursor, "SELECT * FROM (" + SALE_LIST +
                           " ORDER BY s.sold_at DESC, s.id DESC) WHERE ROWNUM <= 5 ORDER BY sold_at DESC, id DESC"),
            "low_stock": rows(cursor, "SELECT * FROM (" + PRODUCTS +
                              " WHERE st.quantity <= st.reorder_level ORDER BY st.quantity, p.id)"
                              " WHERE ROWNUM <= 8 ORDER BY quantity, id"),
        }


@router.get("/reports")
def report_catalog():
    return [{"id": key, **report} for key, report in REPORTS.items()]


@router.get("/reports/{report_id}")
def report(report_id: str):
    definition = REPORTS.get(report_id)
    if definition is None:
        raise HTTPException(404, "Report not found.")
    with transaction() as cursor:
        result = rows(cursor, definition["sql"])
        return {"id": report_id, **definition, "rows": result, "count": len(result)}
