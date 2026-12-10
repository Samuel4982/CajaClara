import hashlib
import hmac
import json
import re
import secrets
from datetime import datetime
from urllib.parse import parse_qs

from .config import ADMIN_DIGEST, PE
from .security import check_rate, secret_hash
from .storage import DASHBOARD_RECEIPT, admin_backup, db
from .validation import ClientError, record_id


def admin_request(http, method, route, query, ip):
    if not ADMIN_DIGEST:
        raise ClientError(404, "Recurso no encontrado.")
    check_rate(("admin", ip), 30, 60)
    header = http.headers.get("Authorization", "")
    match = re.fullmatch(r"Bearer ([0-9a-f]{64})", header, re.I)
    if not match or not hmac.compare_digest(hashlib.sha256(match[1].encode()).hexdigest(), ADMIN_DIGEST):
        raise ClientError(401, "Se requiere la credencial administrativa.", {"WWW-Authenticate": "Bearer"})
    if method in ("POST", "PATCH", "DELETE"):
        check_rate(("admin-write", ip), 8, 60)
    if method in ("POST", "PATCH") and http.headers.get_content_type() != "application/json":
        raise ClientError(415, "Envía los datos en formato JSON.")

    if method == "GET":
        return admin_list(http, route, query)
    user_match = re.fullmatch(r"users/([1-9][0-9]{0,8})", route)
    if method == "PATCH" and user_match:
        return http.json(200, admin_update_user(int(user_match[1]), http.body()))
    item_match = re.fullmatch(r"receipts/([0-9a-f-]{36})", route)
    if method == "DELETE" and item_match:
        return http.json(200, admin_delete_receipt(record_id(item_match[1])))
    if method == "POST" and route == "reset":
        try:
            ident = record_id(http.headers.get("Idempotency-Key"))
        except ClientError:
            raise ClientError(400, "Envía un UUID en la cabecera Idempotency-Key.") from None
        return http.json(200, admin_reset(ident, http.body()))
    raise ClientError(404, "Recurso administrativo no encontrado.")

def admin_list(http, route, query):
    with db() as conn:
        if route == "users":
            users = conn.execute("SELECT u.id,u.name,u.phone,u.role,u.business,b.name AS business_name "
                                 "FROM users u LEFT JOIN businesses b ON b.id=u.business ORDER BY u.id")
            return http.json(200, {"users": [dict(user) for user in users]})
        if route == "businesses":
            businesses = conn.execute("SELECT b.id,b.name,"
                                      "(SELECT count(*) FROM receipts r WHERE r.business=b.id) AS receipts,"
                                      "(SELECT count(*) FROM batches s WHERE s.business=b.id) AS batches "
                                      "FROM businesses b ORDER BY b.id")
            return http.json(200, {"businesses": [dict(business) for business in businesses]})
        match = re.fullmatch(r"businesses/([1-9][0-9]{0,8})/receipts", route)
        if match:
            business = int(match[1])
            if not conn.execute("SELECT 1 FROM businesses WHERE id=?", (business,)).fetchone():
                raise ClientError(404, "Negocio no encontrado.")
            try:
                params = parse_qs(query, max_num_fields=8)
                limit = int(params.get("limit", ["50"])[0])
                offset = int(params.get("offset", ["0"])[0])
                if not 1 <= limit <= 100 or not 0 <= offset <= 2_147_483_647:
                    raise ValueError
            except ValueError:
                raise ClientError(400, "Usa un limit entre 1 y 100 y un offset válido.") from None
            rows = conn.execute(f"SELECT {DASHBOARD_RECEIPT} FROM receipts WHERE business=? "
                                "ORDER BY created DESC,id DESC LIMIT ? OFFSET ?", (business, limit + 1, offset)).fetchall()
            return http.json(200, {"receipts": [dict(row) for row in rows[:limit]],
                                   "next_offset": offset + limit if len(rows) > limit else None})
    raise ClientError(404, "Recurso administrativo no encontrado.")

def admin_update_user(ident, data):
    if not data or set(data) - {"phone", "code"}:
        raise ClientError(400, "Envía phone, code o ambos.")
    if "phone" in data and (not isinstance(data["phone"], str) or not re.fullmatch(r"9[0-9]{8}", data["phone"])):
        raise ClientError(400, "El celular debe contener 9 dígitos y empezar con 9.")
    if "code" in data and (not isinstance(data["code"], str) or not re.fullmatch(r"[0-9]{10}", data["code"])):
        raise ClientError(400, "El código debe ser texto con exactamente 10 dígitos.")
    with db() as conn:
        conn.execute("BEGIN IMMEDIATE")
        row = conn.execute("SELECT id,name,phone,role,business,salt,secret FROM users WHERE id=?", (ident,)).fetchone()
        if not row:
            raise ClientError(404, "Usuario no encontrado.")
        phone = data.get("phone", row["phone"])
        salt, secret = row["salt"], row["secret"]
        if "code" in data and not hmac.compare_digest(secret_hash(data["code"], salt), secret):
            salt = secrets.token_hex(16)
            secret = secret_hash(data["code"], salt)
        revoked = 0
        if phone != row["phone"] or secret != row["secret"]:
            if conn.execute("SELECT 1 FROM users WHERE phone=? AND id<>?", (phone, ident)).fetchone():
                raise ClientError(409, "Ese número ya pertenece a otro usuario.")
            conn.execute("UPDATE users SET phone=?,salt=?,secret=? WHERE id=?", (phone, salt, secret, ident))
            revoked = conn.execute("DELETE FROM sessions WHERE user=?", (ident,)).rowcount
        user = {key: row[key] for key in ("id", "name", "role", "business")}
        user["phone"] = phone
    return {"user": user, "sessions_revoked": revoked}

def admin_delete_receipt(ident):
    with db() as conn:
        conn.execute("BEGIN IMMEDIATE")
        item = conn.execute("SELECT business,batch FROM receipts WHERE id=?", (ident,)).fetchone()
        if not item:
            return {"id": ident, "deleted": False}
        backup = admin_backup()
        conn.execute("INSERT INTO deleted_receipts VALUES (?,?)", (ident, item["business"]))
        conn.execute("DELETE FROM receipts WHERE id=?", (ident,))
        if item["batch"]:
            count = conn.execute("SELECT count(*) FROM receipts WHERE batch=?", (item["batch"],)).fetchone()[0]
            if count:
                conn.execute("UPDATE batches SET count=? WHERE id=?", (count, item["batch"]))
            else:
                conn.execute("DELETE FROM batches WHERE id=?", (item["batch"],))
    return {"id": ident, "deleted": True, "backup": backup}

def admin_reset(ident, data):
    if data == {"scope": "all"}:
        business = None
    elif set(data) == {"business_id"} and type(data["business_id"]) is int and 0 < data["business_id"] <= 999999999:
        business = data["business_id"]
    else:
        raise ClientError(400, "Indica un business_id o un scope con valor all.")
    scope = "all" if business is None else f"business:{business}"
    with db() as conn:
        conn.execute("BEGIN IMMEDIATE")
        previous = conn.execute("SELECT scope,result FROM admin_resets WHERE id=?", (ident,)).fetchone()
        if previous:
            if previous["scope"] != scope:
                raise ClientError(409, "Esa clave de reinicio ya se usó con otro alcance.")
            return json.loads(previous["result"])
        business_ids = [row["id"] for row in conn.execute("SELECT id FROM businesses")]
        if business is not None and business not in business_ids:
            raise ClientError(404, "Negocio no encontrado.")
        where, args = (" WHERE business=?", (business,)) if business is not None else ("", ())
        receipts = conn.execute("SELECT count(*) FROM receipts" + where, args).fetchone()[0]
        batches = conn.execute("SELECT count(*) FROM batches" + where, args).fetchone()[0]
        backup = admin_backup() if receipts or batches else None
        reset_at = datetime.now(PE).isoformat()
        conn.execute("INSERT INTO deleted_receipts(id,business) SELECT id,business FROM receipts" + where, args)
        conn.execute("DELETE FROM receipts" + where, args)
        conn.execute("DELETE FROM batches" + where, args)
        conn.execute("DELETE FROM demo_receipt_claims" + where, args)
        reset_businesses = [business] if business is not None else business_ids
        conn.executemany("INSERT INTO receipt_resets VALUES (?,?) "
                         "ON CONFLICT(business) DO UPDATE SET reset_at=excluded.reset_at",
                         ((item, reset_at) for item in reset_businesses))
        result = {"scope": scope, "receipts_deleted": receipts, "batches_deleted": batches,
                  "reset_at": reset_at, "backup": backup}
        conn.execute("INSERT INTO admin_resets VALUES (?,?,?)", (ident, scope, json.dumps(result)))
    return result
