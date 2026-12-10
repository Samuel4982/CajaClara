import os
import secrets
import sqlite3
import tempfile
import uuid
from contextlib import closing, contextmanager
from pathlib import Path

from .config import DATA, DEMO_RECEIPT_PRESETS
from .security import secret_hash


SQL_RECEIPT = "id,business,provider,number,amount,issued,kind,status,note,created,batch,code,captured_at"
DASHBOARD_RECEIPT = SQL_RECEIPT + ",(SELECT name FROM users WHERE id=receipts.author) AS registered_by"


@contextmanager
def db():
    conn = sqlite3.connect(DATA / "caja.sqlite", timeout=8)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys=ON")
    try:
        with conn:
            yield conn
    finally:
        conn.close()


def initialize():
    DATA.mkdir(parents=True, exist_ok=True)
    with db() as conn:
        conn.execute("PRAGMA journal_mode=WAL")
        conn.executescript("""
            CREATE TABLE IF NOT EXISTS businesses (id INTEGER PRIMARY KEY, name TEXT NOT NULL);
            CREATE TABLE IF NOT EXISTS users (
                id INTEGER PRIMARY KEY, phone TEXT NOT NULL UNIQUE, name TEXT NOT NULL,
                role TEXT NOT NULL CHECK(role IN ('owner','helper','accountant')),
                business INTEGER REFERENCES businesses(id), salt TEXT NOT NULL, secret TEXT NOT NULL);
            CREATE TABLE IF NOT EXISTS sessions (
                token TEXT PRIMARY KEY, user INTEGER NOT NULL REFERENCES users(id), expires INTEGER NOT NULL);
            CREATE TABLE IF NOT EXISTS batches (
                id TEXT PRIMARY KEY, business INTEGER NOT NULL REFERENCES businesses(id),
                period TEXT NOT NULL, created TEXT NOT NULL, count INTEGER NOT NULL);
            CREATE TABLE IF NOT EXISTS receipts (
                id TEXT PRIMARY KEY, business INTEGER NOT NULL REFERENCES businesses(id),
                author INTEGER NOT NULL REFERENCES users(id), provider TEXT NOT NULL,
                number TEXT NOT NULL, amount INTEGER NOT NULL, issued TEXT NOT NULL,
                kind TEXT NOT NULL CHECK(kind IN ('compra','venta')),
                status TEXT NOT NULL CHECK(status IN ('draft','sent','approved','observed')),
                image BLOB NOT NULL, note TEXT NOT NULL DEFAULT '', created TEXT NOT NULL,
                batch TEXT REFERENCES batches(id), code TEXT NOT NULL DEFAULT '',
                captured_at TEXT NOT NULL DEFAULT '');
            CREATE INDEX IF NOT EXISTS receipt_period ON receipts(business,issued,status);
            CREATE INDEX IF NOT EXISTS session_expiry ON sessions(expires);
            CREATE TABLE IF NOT EXISTS receipt_resets (
                business INTEGER PRIMARY KEY REFERENCES businesses(id), reset_at TEXT NOT NULL);
            CREATE TABLE IF NOT EXISTS deleted_receipts (
                id TEXT PRIMARY KEY, business INTEGER NOT NULL REFERENCES businesses(id));
            CREATE TABLE IF NOT EXISTS admin_resets (
                id TEXT PRIMARY KEY, scope TEXT NOT NULL, result TEXT NOT NULL);
            CREATE TABLE IF NOT EXISTS demo_receipt_claims (
                business INTEGER NOT NULL REFERENCES businesses(id),
                preset TEXT NOT NULL, PRIMARY KEY(business,preset));
        """)
        conn.execute("BEGIN IMMEDIATE")
        columns = {column["name"] for column in conn.execute("PRAGMA table_info(receipts)")}
        if "code" not in columns:
            conn.execute("ALTER TABLE receipts ADD COLUMN code TEXT NOT NULL DEFAULT ''")
        if "captured_at" not in columns:
            conn.execute("ALTER TABLE receipts ADD COLUMN captured_at TEXT NOT NULL DEFAULT ''")
        conn.execute("CREATE UNIQUE INDEX IF NOT EXISTS receipt_code_unique ON receipts(code) WHERE code <> ''")
        for row in conn.execute("SELECT id FROM receipts WHERE code=''").fetchall():
            conn.execute("UPDATE receipts SET code=? WHERE id=?", (new_receipt_code(conn, row["id"]), row["id"]))
        for preset, (business, role, provider, amount) in DEMO_RECEIPT_PRESETS.items():
            conn.execute("INSERT OR IGNORE INTO demo_receipt_claims(business,preset) "
                         "SELECT r.business,? FROM receipts r JOIN users u ON u.id=r.author "
                         "WHERE r.business=? AND u.role=? AND r.number=? AND r.provider=? "
                         "AND r.amount=? AND r.kind='compra' LIMIT 1",
                         (preset, business, role, preset, provider, amount))


def new_receipt_code(conn, ident):
    code = "CC-" + uuid.UUID(ident).hex[:12].upper()
    while conn.execute("SELECT 1 FROM receipts WHERE code=?", (code,)).fetchone():
        code = "CC-" + secrets.token_hex(8).upper()
    return code


def provision():
    initialize()
    businesses = [(1, "Bodega Mendoza"), (2, "Minimarket Ramos"), (3, "Bodega Chávez")]
    samples = [("900000001", "Rosa Mendoza", "owner", 1),
               ("900000002", "Jimena Torres", "helper", 1),
               ("900000003", "Rosario Cantú", "accountant", None),
               ("900000004", "Kevin Ramos", "owner", 2),
               ("900000005", "Walter Chávez", "owner", 3)]
    issued_codes = []
    with db() as conn:
        conn.executemany("INSERT OR IGNORE INTO businesses VALUES (?,?)", businesses)
        for phone, name, role, business in samples:
            if conn.execute("SELECT 1 FROM users WHERE phone=? OR (name=? AND role=? AND business IS ?)",
                            (phone, name, role, business)).fetchone():
                continue
            code = f"{secrets.randbelow(10**10):010d}"
            salt = secrets.token_hex(16)
            conn.execute("INSERT INTO users(phone,name,role,business,salt,secret) VALUES(?,?,?,?,?,?)",
                         (phone, name, role, business, salt, secret_hash(code, salt)))
            issued_codes.append((name, phone, code))
    for name, phone, code in issued_codes:
        print(f"{name} | {phone} | {code}", flush=True)


def admin_backup():
    directory = DATA / "admin-backups"
    directory.mkdir(mode=0o700, exist_ok=True)
    fd, filename = tempfile.mkstemp(prefix="antes-de-borrar-", suffix=".sqlite", dir=directory)
    os.close(fd)
    archive = Path(filename)
    try:
        with closing(sqlite3.connect((DATA / "caja.sqlite").as_uri() + "?mode=ro", uri=True)) as source, \
             closing(sqlite3.connect(archive)) as destination:
            source.backup(destination)
            if destination.execute("PRAGMA quick_check").fetchone()[0] != "ok":
                raise RuntimeError("No se pudo verificar la copia previa.")
    except Exception:
        archive.unlink(missing_ok=True)
        raise
    return archive.name
