# Backup and recovery

The recovery set contains a Git bundle, a project folder, a private configuration folder, an Oracle schema dump, verification logs, and a SHA-256 file manifest. Keep the entire recovery set private. The dump contains business records and the private folder contains local credentials.

## Verify and recover the project

Open PowerShell in the timestamped backup directory. Verify the files before restoring.

```powershell
$backup = (Get-Location).Path
Get-Content .\SHA256SUMS.txt | ForEach-Object {
    $expected, $relative = $_ -split '  ', 2
    $actual = (Get-FileHash -Algorithm SHA256 -LiteralPath (Join-Path $backup $relative)).Hash
    if ($actual -ne $expected) { throw "Checksum mismatch for $relative" }
}
git bundle list-heads .\retail-shop-management.bundle
git clone --branch v1.0-stable-before-upgrade .\retail-shop-management.bundle .\recovered-retail
```

Use a new checkout destination outside the recovery folder if you want to keep the recovery folder unchanged. The `project` folder also contains a standalone file copy. Restore each file from `private-config` to the same relative location in the new project, including `backend/.env`. Keep those files out of Git. Recreate the Python virtual environment and reinstall frontend dependencies using the commands in `README.md`.

## Restore Oracle XE 10.2

Restore into a clean Oracle XE 10.2 instance. The following steps assume the destination host serves Oracle XE at `localhost:1521/XE`. Verify the destination before importing. Use Oracle 10g's original `imp.exe`.

Have the destination administrator create a new `RETAIL_APP` owner. For a default XE installation, open `sqlplus -L /nolog` and execute the following. The hidden prompt accepts a fresh alphanumeric owner password.

```sql
CONNECT SYS@localhost:1521/XE AS SYSDBA
WHENEVER SQLERROR EXIT SQL.SQLCODE
SET VERIFY OFF
ACCEPT owner_password CHAR PROMPT 'New RETAIL_APP password: ' HIDE
CREATE USER RETAIL_APP IDENTIFIED BY "&owner_password"
    DEFAULT TABLESPACE USERS TEMPORARY TABLESPACE TEMP QUOTA UNLIMITED ON USERS;
UNDEFINE owner_password
GRANT CREATE SESSION, CREATE TABLE, CREATE SEQUENCE, CREATE VIEW, CREATE TRIGGER TO RETAIL_APP;
EXIT
```

From the backup directory, inspect the dump and then import it as the new owner. Each command prompts for the owner password. Use the source character set recorded in the export log if your Oracle client environment requires an explicit `NLS_LANG`.

```powershell
imp.exe 'retail_app@//localhost:1521/XE' FILE=oracle/retail_app.dmp SHOW=Y FULL=Y
imp.exe 'retail_app@//localhost:1521/XE' FILE=oracle/retail_app.dmp FROMUSER=RETAIL_APP TOUSER=RETAIL_APP ROWS=Y INDEXES=Y CONSTRAINTS=Y GRANTS=N IGNORE=N LOG=restore-retail-app.log
```

Check the import log and compare table row counts with the export log. From the recovered project root, connect as `RETAIL_APP` and run `@database/10_verify_data.sql`. Use the schema dump for restoration of existing data.

## Restore Data Explorer access

After the schema import succeeds, open `sqlplus -L /nolog` from the recovered project root.

```sql
CONNECT SYS@localhost:1521/XE AS SYSDBA
@database/provision_explorer.sql
EXIT
```

Enter a fresh reader password at the hidden prompt. The script grants `CREATE SESSION` and `SELECT` on the 14 approved objects. If `RETAIL_READER` already exists on the destination, have the administrator audit its grants before using it. As the reader, `SELECT privilege FROM session_privs;` should return only `CREATE SESSION`, and `SELECT role FROM session_roles;` should return zero rows. Check the object grants with `SELECT owner, table_name, privilege, grantable FROM user_tab_privs_recd ORDER BY table_name;`.

Update the restored `backend/.env` with the destination DSN and new owner and reader passwords. Keep `ORACLE_EXPLORER_USER=RETAIL_READER` and the existing JDBC Thin settings. Start the backend and frontend using `README.md`. Open Data Explorer, confirm that the approved objects appear, and run `SELECT * FROM PRODUCTS;`.
