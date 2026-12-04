# Retail Shop Management

React and FastAPI manage the catalog, inventory, customers, staff, checkout, discounts, returns, and reports. Oracle Database XE 10.2 stores the records and enforces stock deduction and return auditing. See the [database project and verification record](docs/PROJECT.md).

## Windows setup

The local Oracle XE 10.2 installation bundles a JDBC Thin driver that works with the installed JDK 23 and 64-bit Python. Set `ORACLE_CONNECTION_MODE=jdbc` in `backend/.env`. Keep `java.exe` and the XE `sqlplus.exe` on PATH. The backend looks for `jdbc/lib/ojdbc14.jar` under the Oracle home that owns SQL*Plus. If more than one Oracle home is installed, set `ORACLE_JDBC_JAR` to the full path of the 10g XE JAR. Use `ORACLE_DSN=localhost:1521/XE` and the application schema owner's credentials. JDBC mode uses password authentication over the local TCP listener and leaves the server and Oracle Net configuration alone.

For direct Python connectivity, set `ORACLE_CONNECTION_MODE=thick` and install [Oracle Instant Client Basic 12.1.0.2 for Windows x64](https://www.oracle.com/database/technologies/instant-client/win-64-downloads.html) with the Microsoft Visual C++ 2010 x64 runtime. Extract the Basic package to `C:\oracle\instantclient_12_1` or use the directory containing its `oci.dll`. The 32-bit XE 10.2 server keeps running as the database. [Driver compatibility](https://python-oracledb.readthedocs.io/en/v3.4.1/user_guide/installation.html)

In PowerShell, create the backend configuration and enter the application account credentials locally.

```powershell
Set-Location 'D:\Project\CSE 302 Project\retail-shop-management\backend'
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
notepad .env
```

Set `ORACLE_USER` and `ORACLE_PASSWORD` to the schema owner's credentials, `ORACLE_DSN=localhost:1521/XE`, and `ORACLE_CLIENT_LIB_DIR=C:/oracle/instantclient_12_1` if you used the example location. Set `ORACLE_CONFIG_DIR` only if the client needs a custom Oracle Net configuration. Keep `.env` local.

Check that the configured directory contains the actual `oci.dll` from the Basic ZIP. If a password-based login returns `ORA-12638`, use a separate Oracle Net configuration directory for this application. Create a `sqlnet.ora` in that directory containing the line below, then set `ORACLE_CONFIG_DIR` in `backend/.env` to that directory and restart FastAPI. Use the same directory as `TNS_ADMIN` in your SQL*Plus PowerShell session. If the error becomes `ORA-01017`, confirm the schema owner's username and password with the database administrator.

```text
SQLNET.AUTHENTICATION_SERVICES = (NONE)
```

### Inspect or initialize the Oracle schema

Use the SQL*Plus that ships with XE to log in as the application schema owner. Execute the commands from the database directory so the script paths resolve. SQL*Plus prompts for the password.

```powershell
Set-Location 'D:\Project\CSE 302 Project\retail-shop-management\database'
sqlplus -L 'retail_app@localhost:1521/XE'
```

```sql
SELECT banner FROM v$version;
SELECT object_type, object_name, status FROM user_objects ORDER BY object_type, object_name;
```

For an existing populated project schema, run `@10_verify_data.sql`. For a fresh installation, have the database administrator create a dedicated owner (for example, `retail_app`) with `CREATE SESSION`, `CREATE TABLE`, `CREATE SEQUENCE`, `CREATE VIEW`, `CREATE TRIGGER`, and sufficient quota on its default tablespace. Then sign in as that owner and run:

```sql
@install.sql
@07_required_queries.sql
@08_test_constraints.sql
@09_test_triggers.sql
@10_verify_data.sql
```

The installer checks for existing project objects before issuing DDL and commits its seed data after verification. Oracle commits DDL implicitly, so inspect any objects left by a failed installation. Constraint and trigger checks roll back their test rows. Trigger checks advance sequences.

### Start the application

Open two PowerShell terminals. If a prior Uvicorn or Vite instance is already running, stop it in its own terminal with **Ctrl+C** before starting another copy.

**Terminal 1**

```powershell
Set-Location 'D:\Project\CSE 302 Project\retail-shop-management\backend'
if (-not (Test-Path .\.venv\Scripts\python.exe)) { py -m venv .venv }
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
```

**Terminal 2**

```powershell
Set-Location 'D:\Project\CSE 302 Project\retail-shop-management\frontend'
npm.cmd ci
npm.cmd run dev
```

Open `http://localhost:5173`. The Vite proxy sends `/api` to FastAPI on port 8000. If deploying the frontend separately, set `VITE_API_URL` during its build or route `/api` to FastAPI through the web server.

```powershell
Invoke-RestMethod http://localhost:5173/api/health
Invoke-RestMethod http://localhost:5173/api/dashboard
npm.cmd run build
```

Confirm the health response reports Oracle 10.2 and either `jdbc-thin` or `thick` mode before running checkout or report verification.

## Data Explorer

Data Explorer is intended for the local workstation. Keep FastAPI bound to loopback and do not publish the explorer routes through an external reverse proxy. The editor supports joins, aggregates, subqueries and WITH clauses. Run Query executes a single statement, Run Selected executes the highlighted statement, and Run All executes up to eight semicolon-separated statements in order. Each statement is validated separately, and an error appears in its own result tab. Results show row count and elapsed time, with CSV export for the active tab and a limit of 500 rows per statement.

Schema Explorer lists the approved tables, views, and metadata names. The editor suggests table and column names as you type. Use Ctrl + Space to request suggestions and Tab or Enter to accept one. Named saved queries and recent statements are stored in the current browser. Clear History removes recent statements without removing saved queries.

The following Oracle 10g metadata names expose approved RETAIL_APP catalog columns: `TAB`, `TABS`, `USER_TABLES`, `USER_VIEWS`, `USER_CONSTRAINTS`, `USER_TRIGGERS`, `USER_SEQUENCES`, `USER_INDEXES`, and `USER_TAB_COLUMNS`. The sequence mapping reads a fixed catalog projection using the existing application connection because the reader cannot see the owner's sequences. All editor SQL runs under RETAIL_READER. Sequence access and arbitrary dictionary queries are blocked.

From the repository root, open SQL*Plus and connect as a database administrator. SQL*Plus prompts for the SYS password.

```powershell
sqlplus -L /nolog
```

```sql
CONNECT SYS@localhost:1521/XE AS SYSDBA
@database/provision_explorer.sql
```

Enter a unique 16–30 character alphanumeric password at the hidden prompt. The script creates `RETAIL_READER` with `CREATE SESSION` and direct `SELECT` grants on the 14 approved retail objects. The account unlocks after the grants succeed. If the account already exists, have the administrator inspect its grants before continuing. Add `ORACLE_EXPLORER_PASSWORD` to the ignored local `backend/.env` and restart FastAPI. The explorer uses the existing `ORACLE_DSN` and bundled JDBC driver.
