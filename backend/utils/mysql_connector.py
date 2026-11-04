import pymysql
import pymysql.cursors
import ipaddress
import os
import json
from cryptography.fernet import Fernet

# Encryption key path
KEY_PATH = os.path.join(os.path.dirname(__file__), '..', '..', 'database', 'prism.key')

def get_or_create_key() -> bytes:
    key_path = os.path.abspath(KEY_PATH)
    if os.path.exists(key_path):
        with open(key_path, 'rb') as f:
            return f.read()
    key = Fernet.generate_key()
    os.makedirs(os.path.dirname(key_path), exist_ok=True)
    with open(key_path, 'wb') as f:
        f.write(key)
    return key

def encrypt_password(password: str) -> str:
    key = get_or_create_key()
    cipher = Fernet(key)
    return cipher.encrypt(password.encode()).decode()

def decrypt_password(encrypted: str) -> str:
    key = get_or_create_key()
    cipher = Fernet(key)
    return cipher.decrypt(encrypted.encode()).decode()

def is_loopback(host: str) -> bool:
    if host.lower() == 'localhost':
        return True
    try:
        return ipaddress.ip_address(host).is_loopback
    except ValueError:
        return False

def tls_options(host: str) -> dict:
    # Traffic to this machine never crosses a network, so PyMySQL's default is
    # fine: encrypt if the server offers it. Anywhere else TLS is required, and
    # PyMySQL refuses before sending the password if the server can't do it.
    # Without a CA the link is encrypted but the server's identity isn't checked.
    if is_loopback(host):
        return {}
    return {"ssl": {"ca": os.getenv("PRISM_MYSQL_SSL_CA") or None}}

def get_connection(host: str, port: int, database: str,
                   username: str, password: str) -> pymysql.connections.Connection:
    return pymysql.connect(
        host=host,
        port=port,
        database=database,
        user=username,
        password=password,
        cursorclass=pymysql.cursors.DictCursor,
        connect_timeout=10,
        read_timeout=30,
        write_timeout=30,
        auth_plugin_map={'caching_sha2_password': 'caching_sha2_password'},
        **tls_options(host)
    )

def test_connection(host: str, port: int, database: str,
                    username: str, password: str) -> dict:
    try:
        conn = get_connection(host, port, database, username, password)
        cursor = conn.cursor()
        cursor.execute("SELECT VERSION() as version")
        result = cursor.fetchone()
        conn.close()
        return {
            "success": True,
            "message": "Connected successfully",
            "version": result.get('version', 'Unknown')
        }
    except pymysql.err.OperationalError as e:
        code = e.args[0]
        if code == 2026:
            return {"success": False, "message": f"The MySQL server at {host} doesn't offer an encrypted connection. Prism requires TLS for servers on another machine, so enable TLS on the server."}
        elif code == 2003 and 'SSL' in str(e):
            return {"success": False, "message": f"Couldn't set up an encrypted connection to {host}. Check the server's TLS setup and, if set, the certificate in PRISM_MYSQL_SSL_CA."}
        elif code == 2003:
            return {"success": False, "message": f"Cannot reach server at {host}:{port}. Check host and port."}
        elif code == 2013:
            return {"success": False, "message": "Connection timed out. Check if MySQL is running."}
        elif code == 1045:
            return {"success": False, "message": f"Wrong username or password for user '{username}'."}
        elif code == 1049:
            return {"success": False, "message": f"Database '{database}' does not exist."}
        elif code == 1044:
            return {"success": False, "message": f"User '{username}' has no access to database '{database}'. Run: GRANT SELECT ON {database}.* TO '{username}'@'{host}'; FLUSH PRIVILEGES;"}
        else:
            return {"success": False, "message": f"Connection error ({code}): {str(e)}"}
    except pymysql.err.InternalError as e:
        return {"success": False, "message": f"MySQL error: {str(e)}"}
    except Exception as e:
        msg = str(e)
        if 'caching_sha2_password' in msg:
            return {"success": False, "message": "Authentication plugin issue. Run in MySQL: ALTER USER '{username}'@'{host}' IDENTIFIED WITH mysql_native_password BY 'your_password'; FLUSH PRIVILEGES;"}
        elif 'SSL' in msg:
            return {"success": False, "message": "Encrypted connection failed. Check your MySQL server's TLS configuration."}
        return {"success": False, "message": f"Unexpected error: {msg}"}

def get_schema(host: str, port: int, database: str,
               username: str, password: str) -> list:
    conn = get_connection(host, port, database, username, password)
    try:
        cursor = conn.cursor()
        # Get all tables
        cursor.execute("""
            SELECT TABLE_NAME, TABLE_ROWS, TABLE_COMMENT
            FROM INFORMATION_SCHEMA.TABLES
            WHERE TABLE_SCHEMA = %s
            AND TABLE_TYPE = 'BASE TABLE'
            ORDER BY TABLE_NAME
        """, (database,))
        tables = cursor.fetchall()

        result = []
        for table in tables:
            table_name = table['TABLE_NAME']
            # Get columns for each table
            cursor.execute("""
                SELECT COLUMN_NAME, DATA_TYPE, IS_NULLABLE, COLUMN_KEY
                FROM INFORMATION_SCHEMA.COLUMNS
                WHERE TABLE_SCHEMA = %s AND TABLE_NAME = %s
                ORDER BY ORDINAL_POSITION
            """, (database, table_name))
            columns = cursor.fetchall()

            result.append({
                "table_name": table_name,
                "row_count": table.get('TABLE_ROWS', 0),
                "comment": table.get('TABLE_COMMENT', ''),
                "columns": [{
                    "name": col['COLUMN_NAME'],
                    "type": col['DATA_TYPE'],
                    "nullable": col['IS_NULLABLE'] == 'YES',
                    "key": col['COLUMN_KEY']
                } for col in columns]
            })
        return result
    finally:
        conn.close()

def execute_query(host: str, port: int, database: str,
                  username: str, password: str, sql: str) -> dict:
    conn = get_connection(host, port, database, username, password)
    try:
        cursor = conn.cursor()
        # Enforce read only
        cursor.execute("SET SESSION TRANSACTION READ ONLY")
        cursor.execute(sql)
        rows = cursor.fetchmany(10000)  # Max 10k rows
        if not rows:
            return {"columns": [], "rows": [], "row_count": 0}
        columns = [{"name": k, "type": "text"} for k in rows[0].keys()]
        return {
            "columns": columns,
            "rows": [dict(r) for r in rows],
            "row_count": len(rows)
        }
    finally:
        conn.close()