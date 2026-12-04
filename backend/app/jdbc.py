"""Connect to local Oracle XE with its bundled JDBC Thin driver."""

import base64
from datetime import date, datetime
from decimal import Decimal
import os
from pathlib import Path
import re
import shutil
import subprocess


class JdbcError(RuntimeError):
    def __init__(self, code, message=""):
        self.code = code
        self.full_code = f"ORA-{code:05d}"
        self.message = message
        super().__init__(self.full_code)


def encode(value):
    return base64.b64encode(value.encode("utf-8")).decode("ascii")


def decode(value):
    return base64.b64decode(value).decode("utf-8")


def bind(value):
    if value is None or value == "":
        return "0"
    if isinstance(value, (int, Decimal)):
        return f"N{value}"
    if isinstance(value, date):
        return f"D{value.isoformat()}"
    return "S" + encode(value)


def read_cell(value):
    match value[0]:
        case "0":
            return None
        case "N":
            return Decimal(value[1:])
        case "D":
            return datetime.fromisoformat(value[1:])
        case "S":
            return decode(value[1:])
        case _:
            raise RuntimeError("Invalid JDBC result type")


class JdbcConnection:
    mode = "jdbc-thin"

    def __init__(self, *, user, password, dsn, jar):
        source = Path(__file__).with_name("OracleJdbc.java")
        self.process = subprocess.Popen(
            ["java", "-cp", str(jar), str(source)],
            stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
            text=True, encoding="ascii",
            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
        )
        try:
            self.send("\n".join(map(encode, (dsn, user, password))))
            command, banner, driver = self.receive().split(" ")
            if command != "READY":
                raise JdbcError(17002)
            version = re.search(r"\b10\.2\.\d+\.\d+\.\d+\b", decode(banner))
            self.version = version.group() if version else ""
            self.client_version = decode(driver)
        except BaseException:
            self.close()
            raise

    def send(self, command):
        try:
            self.process.stdin.write(command + "\n")
            self.process.stdin.flush()
        except OSError as exc:
            raise JdbcError(17002) from exc

    def receive(self):
        line = self.process.stdout.readline()
        if not line:
            raise JdbcError(17002)
        line = line.rstrip("\r\n")
        if line.startswith("ERROR "):
            _, code, message = line.split(" ", 2)
            raise JdbcError(int(code), decode(message))
        return line

    def cursor(self):
        return JdbcCursor(self)

    def commit(self):
        self.send("COMMIT")
        self.receive()

    def rollback(self):
        self.send("ROLLBACK")
        self.receive()

    def close(self):
        self.process.stdin.close()
        try:
            self.process.wait(timeout=3)
        except subprocess.TimeoutExpired:
            self.process.kill()
            self.process.wait()
        finally:
            self.process.stdout.close()

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        self.close()


class JdbcCursor:
    def __init__(self, connection):
        self.connection = connection

    def execute(self, statement, parameters=None, **kwargs):
        params = parameters if parameters is not None else kwargs
        values = []

        def positional(match):
            if match.group(1) is None:
                return match.group()
            values.append(bind(params[match.group(1)]))
            return "?"

        # Preserve string literals and quoted identifiers when translating binds.
        sql = re.sub(r"""'(?:''|[^'])*'|"(?:""|[^"])*"|:([a-zA-Z_]\w*)""", positional, statement)
        self._execute(["EXEC", encode(sql), *values])

    def select(self, statement, limit):
        self._execute(["QUERY", encode(statement), str(limit)])

    def _execute(self, command):
        self.connection.send(" ".join(command))
        response = self.connection.receive()
        self.description = None
        self.results = iter(())
        if response.startswith("UPDATE "):
            self.rowcount = int(response.split()[1])
            return
        self.description = [(decode(name),) for name in response.split(" ")[1:]]
        rows = []
        while (response := self.connection.receive()) != "END":
            rows.append(tuple(map(read_cell, response.split(" ")[1:])))
        self.rowcount = len(rows)
        self.results = iter(rows)

    def fetchone(self):
        return next(self.results, None)

    def fetchall(self):
        return list(self.results)

    def __iter__(self):
        return self.results

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        pass


def bundled_jar():
    configured = os.getenv("ORACLE_JDBC_JAR")
    if configured:
        return Path(configured)
    sqlplus = shutil.which("sqlplus")
    if sqlplus:
        return Path(sqlplus).resolve().parents[1] / "jdbc" / "lib" / "ojdbc14.jar"
    return None
