from decimal import Decimal

from ..database import connect


OWNER = "RETAIL_APP"
OBJECTS = frozenset("""
    CATEGORIES CUSTOMERS DISCOUNTS EMPLOYEES PRODUCTS RETURNS RETURN_LOG SALES SALE_ITEMS STOCK
    VW_DISCOUNTED_PRODUCTS VW_EMPLOYEE_SALES VW_RETURN_DETAILS VW_SALE_TOTALS
""".split())
APPROVED = ", ".join(f"'{name}'" for name in sorted(OBJECTS))
SEQUENCE_COLUMNS = (
    "SEQUENCE_NAME", "MIN_VALUE", "MAX_VALUE", "INCREMENT_BY", "CYCLE_FLAG",
    "ORDER_FLAG", "CACHE_SIZE", "LAST_NUMBER",
)

# Each projection uses Oracle 10g dictionary columns. The SQL is fixed and
# scoped independently of the filters supplied in the editor.
CATALOG = {
    "TAB": ("ALL_OBJECTS", "owner", "object_name",
            "OBJECT_NAME TNAME, OBJECT_TYPE TABTYPE, CAST(NULL AS NUMBER) CLUSTERID"),
    "USER_TABLES": ("ALL_TABLES", "owner", "table_name",
                    "TABLE_NAME, TABLESPACE_NAME, CLUSTER_NAME, IOT_NAME, STATUS, NUM_ROWS, "
                    "BLOCKS, AVG_ROW_LEN, LAST_ANALYZED, TEMPORARY, PARTITIONED, LOGGING"),
    "USER_VIEWS": ("ALL_VIEWS", "owner", "view_name", "VIEW_NAME, TEXT_LENGTH, TEXT"),
    "USER_CONSTRAINTS": ("ALL_CONSTRAINTS", "owner", "table_name",
                        "CONSTRAINT_NAME, CONSTRAINT_TYPE, TABLE_NAME, SEARCH_CONDITION, R_OWNER, "
                        "R_CONSTRAINT_NAME, DELETE_RULE, STATUS, DEFERRABLE, DEFERRED, VALIDATED, "
                        "GENERATED, LAST_CHANGE, INDEX_OWNER, INDEX_NAME"),
    "USER_TRIGGERS": ("ALL_TRIGGERS", "table_owner", "table_name",
                     "TRIGGER_NAME, TRIGGER_TYPE, TRIGGERING_EVENT, TABLE_OWNER, BASE_OBJECT_TYPE, "
                     "TABLE_NAME, COLUMN_NAME, REFERENCING_NAMES, WHEN_CLAUSE, STATUS, DESCRIPTION, "
                     "ACTION_TYPE, TRIGGER_BODY"),
    "USER_INDEXES": ("ALL_INDEXES", "table_owner", "table_name",
                     "INDEX_NAME, INDEX_TYPE, TABLE_OWNER, TABLE_NAME, TABLE_TYPE, UNIQUENESS, "
                     "COMPRESSION, TABLESPACE_NAME, STATUS, NUM_ROWS, DISTINCT_KEYS, LAST_ANALYZED, PARTITIONED"),
    "USER_TAB_COLUMNS": ("ALL_TAB_COLUMNS", "owner", "table_name",
                         "TABLE_NAME, COLUMN_NAME, DATA_TYPE, DATA_TYPE_MOD, DATA_TYPE_OWNER, DATA_LENGTH, "
                         "DATA_PRECISION, DATA_SCALE, NULLABLE, COLUMN_ID, DEFAULT_LENGTH, DATA_DEFAULT, "
                         "CHAR_LENGTH, CHAR_USED, NUM_DISTINCT, NUM_NULLS, LAST_ANALYZED"),
}
CATALOG["TABS"] = CATALOG["USER_TABLES"]
METADATA_COLUMNS = {
    name: [column.strip().split()[-1] for column in projection.split(",")]
    for name, (_, _, _, projection) in CATALOG.items()
}
METADATA_COLUMNS["USER_SEQUENCES"] = list(SEQUENCE_COLUMNS)


def metadata_sql(name):
    if name == "USER_SEQUENCES":
        return sequence_sql()
    source, owner_key, object_key, projection = CATALOG[name]
    extra = {
        "TAB": " AND object_type IN ('TABLE', 'VIEW')",
        "USER_TRIGGERS": f" AND owner = '{OWNER}'",
        "USER_INDEXES": f" AND owner = '{OWNER}'",
    }.get(name, "")
    return (f"SELECT {projection} FROM SYS.{source} "
            f"WHERE {owner_key} = '{OWNER}' AND {object_key} IN ({APPROVED}){extra}")


def sequence_sql():
    # ALL_SEQUENCES hides sequences without SELECT, which would also expose
    # NEXTVAL. Fetch only this fixed catalog projection using the schema owner.
    # The editor SQL itself always runs under RETAIL_READER.
    columns = ", ".join(SEQUENCE_COLUMNS)
    with connect() as connection, connection.cursor() as cursor:
        cursor.execute("SET TRANSACTION READ ONLY")
        cursor.execute(f"SELECT {columns} FROM SYS.USER_SEQUENCES WHERE USER = '{OWNER}'")
        rows = cursor.fetchall()
    projections = []
    for row in rows:
        values = []
        for value, name in zip(row, SEQUENCE_COLUMNS):
            if isinstance(value, (Decimal, int)):
                literal = format(value, "f") if isinstance(value, Decimal) else str(value)
            elif value is None:
                literal = "NULL"
            else:
                literal = "'" + value.replace("'", "''") + "'"
            values.append(f"{literal} AS {name}")
        projections.append("SELECT " + ", ".join(values) + " FROM SYS.DUAL")
    if not projections:
        return ("SELECT CAST(NULL AS VARCHAR2(30)) AS SEQUENCE_NAME, "
                + ", ".join(f"NULL AS {name}" for name in SEQUENCE_COLUMNS[1:])
                + " FROM SYS.DUAL WHERE 1 = 0")
    return " UNION ALL ".join(projections)
