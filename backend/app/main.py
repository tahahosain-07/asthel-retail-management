import logging

import oracledb
from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException

from .config import CORS_ORIGINS
from .database import OracleConfigurationError, connect
from .jdbc import JdbcError
from .routers import analytics, catalog, explorer, transactions

logger = logging.getLogger("uvicorn.error")
app = FastAPI(title="Retail Shop Management API", version="1.0.0")
app.add_middleware(CORSMiddleware, allow_origins=CORS_ORIGINS,
                   allow_methods=["GET", "POST", "PUT"], allow_headers=["Content-Type"])

for router in (catalog.router, transactions.router, analytics.router, explorer.router):
    app.include_router(router, prefix="/api")


def error(status, code, message, fields=None):
    content = {"error": {"code": code, "message": message}}
    if fields:
        content["error"]["fields"] = fields
    return JSONResponse(status_code=status, content=content)


@app.exception_handler(HTTPException)
async def http_error(request: Request, exc: HTTPException):
    return error(exc.status_code, "request_error", str(exc.detail))


@app.exception_handler(RequestValidationError)
async def validation_error(request: Request, exc: RequestValidationError):
    fields = [{"field": ".".join(map(str, item["loc"])), "message": item["msg"]} for item in exc.errors()]
    return error(422, "validation_error", "Check the submitted fields.", fields)


@app.exception_handler(oracledb.Error)
@app.exception_handler(JdbcError)
async def database_error(request: Request, exc: oracledb.Error | JdbcError):
    info = exc if isinstance(exc, JdbcError) else exc.args[0]
    code = getattr(info, "code", None)
    logger.warning("Oracle request failed (%s) on %s", getattr(info, "full_code", code), request.url.path)
    conflicts = {
        1: "A record already uses that unique value.",
        20001: "Insufficient inventory. Refresh stock and adjust the cart.",
        20002: "The return exceeds the quantity still eligible.",
        20003: "The product has no stock record.",
        20004: "The transaction is in an incompatible state.",
        60: "A transaction conflicted. Refresh and try again.",
    }
    if code in conflicts:
        return error(409, "database_conflict", conflicts[code])
    if code in {1400, 1438, 12899, 2290, 2291}:
        return error(422, "database_constraint", "A value violates a database constraint.")
    full_code = getattr(info, "full_code", "")
    connection_errors = {
        "DPI-1047": "Oracle Client could not be loaded. Check ORACLE_CLIENT_LIB_DIR and match the client architecture to Python.",
        "DPI-1072": "Oracle Client is unsupported by the driver. Use Oracle Client 12.1 or 11.2.",
        "ORA-01017": "Oracle rejected the credentials. Check ORACLE_USER and ORACLE_PASSWORD.",
        "ORA-12154": "Oracle could not resolve ORACLE_DSN. Check the connection string or TNS configuration.",
        "ORA-12514": "Oracle listener does not recognize the requested service. Check ORACLE_DSN.",
        "ORA-12541": "Oracle listener is unreachable. Check the listener and ORACLE_DSN.",
        "ORA-12638": "Oracle could not retrieve authentication credentials. Check the Oracle Net authentication configuration.",
        "ORA-01034": "Oracle database is unavailable. Check the database service.",
        "ORA-17002": "The JDBC connection failed. Check Java, the bundled Oracle JDBC driver, and the listener.",
    }
    if full_code in connection_errors:
        return error(503, "oracle_unavailable", f"{connection_errors[full_code]} ({full_code})")
    if code in {942, 2289, 4063, 4098}:
        return error(503, "oracle_schema", f"Oracle schema objects are missing or invalid. Verify the application schema ({full_code}).")
    return error(500, "database_error", f"Oracle could not complete the request ({full_code or 'unknown error'}).")


@app.exception_handler(OracleConfigurationError)
async def configuration_error(request: Request, exc: OracleConfigurationError):
    logger.warning("Backend could not initialize its database connection on %s", request.url.path)
    return error(503, "oracle_unavailable", str(exc))


@app.get("/api/health", tags=["Health"])
def health():
    with connect() as connection:
        with connection.cursor() as cursor:
            cursor.execute("SELECT 1 FROM dual")
            cursor.fetchone()
        if hasattr(connection, "client_version"):
            return {"status": "ok", "database": connection.version,
                    "client": connection.client_version, "mode": connection.mode}
        return {"status": "ok", "database": connection.version,
                "client": ".".join(map(str, oracledb.clientversion())), "mode": "thick"}
