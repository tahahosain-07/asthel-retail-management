from contextlib import contextmanager
import os
from pathlib import Path
import shutil
from threading import Lock

import oracledb

from . import config  # Load the backend environment before connecting.
from .jdbc import JdbcConnection, bundled_jar

_lock = Lock()
_initialized = False
oracledb.defaults.fetch_decimals = True


class OracleConfigurationError(RuntimeError):
    pass


def connect():
    settings = {key: os.getenv("ORACLE_" + key.upper()) for key in ("user", "password", "dsn")}
    missing = [f"ORACLE_{key.upper()}" for key, value in settings.items() if not value]
    if missing:
        raise OracleConfigurationError("Oracle configuration is missing " + ", ".join(missing) + " in backend/.env or the process environment.")

    mode = os.getenv("ORACLE_CONNECTION_MODE", "thick").lower()
    if mode == "jdbc":
        jar = bundled_jar()
        if not shutil.which("java") or jar is None or not jar.is_file():
            raise OracleConfigurationError(
                "JDBC mode requires a JDK on PATH and the bundled ojdbc14.jar. Check ORACLE_JDBC_JAR."
            )
        connection = JdbcConnection(**settings, jar=jar)
    elif mode == "thick":
        connection = connect_thick(settings)
    else:
        raise OracleConfigurationError("ORACLE_CONNECTION_MODE must be thick or jdbc.")

    if not connection.version.startswith("10.2."):
        connection.close()
        raise OracleConfigurationError("Oracle connection points to a server other than Oracle Database 10.2. Check ORACLE_DSN.")
    return connection


def connect_thick(settings):
    global _initialized
    with _lock:
        if not _initialized:
            lib_dir = os.getenv("ORACLE_CLIENT_LIB_DIR") or None
            if os.name == "nt" and lib_dir and not (Path(lib_dir) / "oci.dll").is_file():
                raise OracleConfigurationError(
                    "ORACLE_CLIENT_LIB_DIR does not contain oci.dll. Set it to the Windows "
                    "Oracle Instant Client 12.1 Basic directory matching Python's architecture."
                )
            config_dir = os.getenv("ORACLE_CONFIG_DIR") or None
            oracledb.init_oracle_client(lib_dir=lib_dir, config_dir=config_dir)
            if oracledb.clientversion()[:2] not in {(12, 1), (11, 2)}:
                raise OracleConfigurationError("Oracle 10g requires Oracle Client 12.1 or 11.2.")
            _initialized = True

    return oracledb.connect(**settings)


@contextmanager
def transaction():
    with connect() as connection:
        with connection.cursor() as cursor:
            try:
                yield cursor
                connection.commit()
            except BaseException:
                connection.rollback()
                raise
