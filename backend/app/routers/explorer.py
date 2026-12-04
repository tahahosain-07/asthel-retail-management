from contextlib import contextmanager
from datetime import date
from decimal import Decimal
from ipaddress import ip_address
import os
from threading import BoundedSemaphore
from time import perf_counter

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field
from sqlglot import ErrorLevel, exp, parse, parse_one
from sqlglot.dialects.oracle import Oracle
from sqlglot.errors import SqlglotError
from sqlglot.optimizer.scope import Scope, traverse_scope
from sqlglot.tokens import TokenType

from ..config import CORS_ORIGINS, explorer_credentials
from ..jdbc import JdbcConnection, JdbcError, bundled_jar
from .explorer_metadata import METADATA_COLUMNS, OBJECTS, OWNER, metadata_sql

ACCOUNT = "RETAIL_READER"
FUNCTIONS = frozenset("""
    ABS AVG CASE CAST CEIL COALESCE CONCAT COUNT CURRENT_DATE CURRENT_TIMESTAMP DENSE_RANK
    EXTRACT FLOOR INITCAP LENGTH LOWER LTRIM MAX MIN MOD NULLIF NVL NVL2 POWER
    RANK REGEXP_LIKE REPLACE ROUND ROW_NUMBER RTRIM SIGN SQRT SUBSTR SUBSTRING
    SUM TO_CHAR TO_DATE TO_NUMBER TRIM TRUNC UPPER VARIANCE STDDEV LAG LEAD
    ADD_MONTHS LAST_DAY MONTHS_BETWEEN GREATEST LEAST DECODE DECODE_CASE DATE_TRUNC
""".split())
ROW_LIMIT = 500
BATCH_LIMIT = 8
slots = BoundedSemaphore(2)


def local_access(request: Request):
    try:
        local = request.client and ip_address(request.client.host).is_loopback
    except ValueError:
        local = False
    origin = request.headers.get("origin")
    if not local or request.url.hostname not in {"localhost", "127.0.0.1", "::1"}:
        raise HTTPException(403, "Data Explorer is available only on the local workstation.")
    if origin and origin not in CORS_ORIGINS:
        raise HTTPException(403, "This browser origin is not allowed to use Data Explorer.")


router = APIRouter(prefix="/explorer", tags=["Data Explorer"], dependencies=[Depends(local_access)])


class QueryInput(BaseModel):
    sql: str = Field(min_length=1, max_length=16000)


class Oracle10gGenerator(Oracle.Generator):
    EXCEPT_INTERSECT_SUPPORT_ALL_CLAUSE = False

    def set_operation(self, expression: exp.SetOperation) -> str:
        operator = super().set_operation(expression)
        return operator.replace("EXCEPT", "MINUS", 1) if isinstance(expression, exp.Except) else operator


def checked_sql(sql: str) -> tuple[exp.Expression, list[exp.Table]]:
    try:
        statements = [statement for statement in parse(sql.strip(), read="oracle")
                      if statement is not None and not isinstance(statement, exp.Semicolon)]
        if len(statements) != 1 or not isinstance(statements[0], (exp.Select, exp.SetOperation)):
            raise ValueError("Enter a single SELECT statement, optionally with a WITH clause.")
        query = statements[0]
        tables = {id(table): table for table in query.find_all(exp.Table)}
        metadata_tables = []
        cte_refs = set()
        for scope in traverse_scope(query):
            for node, source in scope.selected_sources.values():
                if isinstance(node, exp.Table) and isinstance(source, Scope) and not node.db and not node.catalog:
                    cte_refs.add(id(node))
        for identity, table in tables.items():
            if identity in cte_refs:
                continue
            if (isinstance(table.this, exp.Identifier) and not table.catalog
                    and table.db.upper() in {"", "SYS"} and table.name.upper() == "DUAL"):
                table.set("this", exp.to_identifier("DUAL"))
                table.set("db", exp.to_identifier("SYS"))
                continue
            if (not isinstance(table.this, exp.Identifier) or table.catalog
                    or (table.db and table.db.upper() != OWNER)
                    or (table.db and table.args["db"].quoted and table.db != OWNER)
                    or table.name.upper() not in OBJECTS | METADATA_COLUMNS.keys()):
                raise ValueError("Queries may read only the approved retail objects and Explorer metadata.")
            if table.this.quoted and table.name != table.name.upper():
                raise ValueError("Use the Oracle object names as shown in Schema Explorer.")
            if table.name.upper() in METADATA_COLUMNS:
                metadata_tables.append(table)
            else:
                table.set("db", exp.to_identifier(OWNER))
        for node in query.walk():
            if isinstance(node, (exp.DML, exp.DDL, exp.Into, exp.Lock, exp.Hint, exp.Parameter, exp.Placeholder, exp.Dot)):
                raise ValueError("Only read-only SELECT queries without hints or parameters are allowed.")
            if isinstance(node, exp.Identifier) and (node.name.upper() in {"NEXTVAL", "CURRVAL"} or "@" in node.name):
                raise ValueError("Sequences and database links are not allowed.")
            if isinstance(node, exp.Func):
                if isinstance(node, exp.If) and isinstance(node.parent, exp.Case):
                    continue
                name = node.name if isinstance(node, exp.Anonymous) else node.sql_name()
                if name.upper() not in FUNCTIONS or isinstance(node.parent, exp.Dot):
                    raise ValueError(f"The function {name} is not available in Data Explorer.")
        return query, metadata_tables
    except RecursionError as exc:
        raise HTTPException(400, "The SQL statement is nested too deeply.") from exc
    except (SqlglotError, ValueError) as exc:
        raise HTTPException(400, f"SQL validation failed. {exc}") from exc


def render_sql(query: exp.Expression, metadata_tables: list[exp.Table]) -> str:
    sources = {}
    try:
        for table in metadata_tables:
            name = table.name.upper()
            if name not in sources:
                sources[name] = parse_one(metadata_sql(name), read="oracle")
            alias = table.args.get("alias") or exp.TableAlias(this=table.this.copy())
            table.replace(exp.Subquery(this=sources[name].copy(), alias=alias.copy()))
        return Oracle10gGenerator(dialect=Oracle(), comments=False, unsupported_level=ErrorLevel.RAISE).generate(query)
    except RecursionError as exc:
        raise HTTPException(400, "The SQL statement is nested too deeply.") from exc
    except SqlglotError as exc:
        raise HTTPException(400, f"SQL validation failed. {exc}") from exc


@contextmanager
def explorer_cursor():
    credentials = explorer_credentials()
    user = (credentials["ORACLE_EXPLORER_USER"] or ACCOUNT).strip().upper()
    if user != ACCOUNT:
        raise HTTPException(503, f"ORACLE_EXPLORER_USER must be {ACCOUNT}.")
    password = credentials["ORACLE_EXPLORER_PASSWORD"]
    dsn = os.environ.get("ORACLE_DSN")
    jar = bundled_jar()
    if not password:
        raise HTTPException(503, f"Set ORACLE_EXPLORER_PASSWORD for {ACCOUNT} in the backend configuration.")
    if not dsn:
        raise HTTPException(503, "Data Explorer requires ORACLE_DSN in the backend configuration.")
    if not jar or not jar.is_file():
        raise HTTPException(503, "Data Explorer could not find the Oracle 10g JDBC JAR. Check ORACLE_JDBC_JAR.")
    if not slots.acquire(blocking=False):
        raise HTTPException(429, "Data Explorer is busy. Try again when a query finishes.")
    try:
        with JdbcConnection(user=user, password=password, dsn=dsn, jar=jar) as connection, connection.cursor() as cursor:
            if not connection.version.startswith("10.2."):
                raise HTTPException(503, "Data Explorer must connect to Oracle Database 10.2.")
            cursor.execute("SET TRANSACTION READ ONLY")
            cursor.execute("SELECT USER FROM dual")
            if cursor.fetchone() != (ACCOUNT,):
                raise HTTPException(503, "The Oracle session is not using the dedicated explorer account.")
            cursor.execute("SELECT privilege FROM session_privs")
            if {row[0] for row in cursor} != {"CREATE SESSION"}:
                raise HTTPException(503, "The explorer account has unexpected Oracle system privileges.")
            cursor.execute("SELECT role FROM session_roles")
            if cursor.fetchone():
                raise HTTPException(503, "The explorer account must have no Oracle roles.")
            yield cursor
    except JdbcError as exc:
        if exc.code == 1017:
            raise HTTPException(503, "Oracle rejected the dedicated explorer login (ORA-01017).") from exc
        if exc.code == 17002:
            raise HTTPException(503, "The Oracle JDBC connection could not be established (ORA-17002).") from exc
        raise HTTPException(400, exc.message or exc.full_code) from exc
    finally:
        slots.release()


@router.get("/schema")
def schema():
    with explorer_cursor() as cursor:
        cursor.execute("""
            SELECT t.table_name, o.object_type, t.column_name, t.data_type
            FROM all_tab_columns t JOIN all_objects o
              ON o.owner = t.owner AND o.object_name = t.table_name
            WHERE t.owner = :owner AND o.object_type IN ('TABLE', 'VIEW')
            ORDER BY t.table_name, t.column_id
        """, owner=OWNER)
        objects = {}
        for name, kind, column, data_type in cursor:
            if name in OBJECTS:
                item = objects.setdefault(name, {"name": name, "kind": kind, "columns": []})
                item["columns"].append({"name": column, "type": data_type})
        missing = OBJECTS - objects.keys()
        if missing:
            raise HTTPException(503, f"{ACCOUNT} cannot see all approved retail objects: {', '.join(sorted(missing))}.")
    return {"owner": OWNER, "objects": list(objects.values()), "metadata": METADATA_COLUMNS}


@router.post("/query")
def query(body: QueryInput):
    statement, metadata_tables = checked_sql(body.sql)
    with explorer_cursor() as cursor:
        sql = render_sql(statement, metadata_tables)
        start = perf_counter()
        cursor.select(sql, ROW_LIMIT + 1)
        elapsed = round((perf_counter() - start) * 1000)
        columns = [column[0] for column in cursor.description]
        rows = cursor.fetchall()
    return {
        "columns": columns,
        "rows": [[str(value) if isinstance(value, Decimal) else value.isoformat() if isinstance(value, date) else value
                  for value in row] for row in rows[:ROW_LIMIT]],
        "elapsed_ms": elapsed,
        "count": min(len(rows), ROW_LIMIT),
        "truncated": len(rows) > ROW_LIMIT,
    }


@router.post("/batch")
def batch(body: QueryInput):
    try:
        tokens = Oracle().tokenize(body.sql)
    except SqlglotError as exc:
        raise HTTPException(400, f"Could not split SQL statements. {exc}") from exc
    statements = []
    start = 0
    has_sql = False
    for token in tokens:
        if token.token_type is TokenType.SEMICOLON:
            if has_sql:
                statements.append(body.sql[start:token.start].strip())
            start = token.end + 1
            has_sql = False
        else:
            has_sql = True
    if has_sql:
        statements.append(body.sql[start:].strip())
    if not 1 <= len(statements) <= BATCH_LIMIT:
        raise HTTPException(400, f"Enter between 1 and {BATCH_LIMIT} semicolon-separated statements.")
    results = []
    for statement in statements:
        try:
            result = query(QueryInput(sql=statement))
        except HTTPException as exc:
            results.append({"sql": statement, "error": exc.detail})
        else:
            results.append({"sql": statement, "result": result})
    return {"results": results}
