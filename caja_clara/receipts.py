import csv
import io
import re
from datetime import datetime

from .auth import cookie
from .config import DEMO_RECEIPT_PRESETS, PE
from .ocr import image_data, read_photo
from .security import check_rate
from .storage import DASHBOARD_RECEIPT, SQL_RECEIPT, db, new_receipt_code
from .validation import ClientError, capture_time, now, period, record_id, text_field


def fetch_data(http, route, user):
    if route == "api/session":
        return http.json(200, {"user": user})
    with db() as conn:
        if route == "api/dashboard":
            if user["role"] == "accountant":
                clients = [dict(row) for row in conn.execute("SELECT * FROM businesses ORDER BY name")]
                rows = conn.execute(f"SELECT {DASHBOARD_RECEIPT} FROM receipts WHERE batch IS NOT NULL ORDER BY created DESC")
                return http.json(200, {"clients": clients, "records": [dict(row) for row in rows]})
            rows = conn.execute(f"SELECT {DASHBOARD_RECEIPT} FROM receipts WHERE business=? ORDER BY created DESC",
                                (user["business"],))
            claims = conn.execute("SELECT preset FROM demo_receipt_claims WHERE business=?", (user["business"],))
            return http.json(200, {"records": [dict(row) for row in rows],
                                   "used_demo_receipts": [claim["preset"] for claim in claims]})
        match = re.fullmatch(r"api/receipts/([\da-f-]+)/photo", route)
        if match:
            item = conn.execute("SELECT business,image,batch FROM receipts WHERE id=?", (record_id(match[1]),)).fetchone()
            if item and ((user["role"] == "accountant" and item["batch"]) or
                         (user["role"] != "accountant" and item["business"] == user["business"])):
                return http.reply(200, item["image"], "image/jpeg")
            raise ClientError(404, "Comprobante no encontrado.")
        match = re.fullmatch(r"api/export/(\d+)/(20\d\d-\d\d)", route)
        if match and user["role"] == "accountant":
            rows = conn.execute(f"SELECT {SQL_RECEIPT} FROM receipts WHERE business=? AND substr(issued,1,7)=? "
                                "AND status='approved' ORDER BY issued", (int(match[1]), period(match[2])))
            output = io.StringIO(newline="")
            writer = csv.writer(output)
            writer.writerow(["Comprobante", "Proveedor", "Tipo", "Monto PEN", "Fecha"])
            for item in rows:
                def csv_safe(value):
                    return "'" + value if value.startswith(("=", "+", "-", "@", "\r", "\n", "\t")) else value
                writer.writerow([csv_safe(item["number"] or item["code"]), csv_safe(item["provider"]), item["kind"],
                                 f'{item["amount"] / 100:.2f}', item["issued"]])
            return http.reply(200, ("\ufeff" + output.getvalue()).encode(), "text/csv; charset=utf-8",
                              {"Content-Disposition": f'attachment; filename="caja-clara-{match[2]}.csv"'})
    raise ClientError(404, "Recurso no encontrado.")

def mutate(http, route, user, token):
    data = http.body()
    if route == "api/logout":
        with db() as conn:
            conn.execute("DELETE FROM sessions WHERE token=?", (token,))
        return http.json(200, {"ok": True}, {"Set-Cookie": cookie("", 0)})
    if route == "api/ocr" and user["role"] != "accountant":
        check_rate(("ocr", user["id"]), 8, 60)
        return http.json(200, read_photo(image_data(data)))
    if route == "api/receipts" and user["role"] != "accountant":
        return save_receipt(http, user, data)
    if route == "api/send" and user["role"] == "owner":
        return send_batch(http, user, data)
    if route == "api/review" and user["role"] == "accountant":
        ident = record_id(data.get("id"))
        action = data.get("action")
        if action not in ("approved", "observed"):
            raise ClientError(400, "Selecciona una acción válida.")
        note = text_field(data, "note", 400) if action == "observed" else ""
        with db() as conn:
            changed = conn.execute("UPDATE receipts SET status=?,note=? WHERE id=? AND batch IS NOT NULL AND status=?",
                                   (action, note, ident, "sent")).rowcount
            if not changed:
                raise ClientError(409, "El estado del comprobante cambió. Actualiza la lista.")
        return http.json(200, {"ok": True})
    raise ClientError(403, "Tu cuenta no tiene permiso para realizar esta acción.")

def save_receipt(http, user, data):
    ident = record_id(data.get("id"))
    replaces = record_id(data["replaces"]) if data.get("replaces") else None
    provider = text_field(data, "provider", 100)
    number = text_field(data, "number", 40, required=False)
    kind = data.get("kind")
    amount = data.get("amount")
    if type(amount) is not int or not 0 < amount <= 100_000_000 or kind not in ("compra", "venta"):
        raise ClientError(400, "Revisa el importe y el tipo del comprobante.")
    preset = data.get("demo_preset")
    if preset is not None:
        configured = DEMO_RECEIPT_PRESETS.get(preset) if isinstance(preset, str) else None
        if replaces or not configured or configured[:2] != (user["business"], user["role"]):
            raise ClientError(400, "Esta boleta de prueba no está disponible para el perfil.")
    elif not replaces and kind == "compra":
        if DEMO_RECEIPT_PRESETS.get(number) == (user["business"], user["role"], provider, amount):
            preset = number
    photo = image_data(data)
    clock = datetime.now(PE)
    created = clock.isoformat(timespec="seconds")
    captured_at = capture_time(data.get("captured_at"), clock)
    captured = captured_at.isoformat(timespec="seconds")
    issued = captured[:10]
    if not "2000-01-01" <= issued <= created[:10]:
        raise ClientError(400, "La fecha de captura no coincide con el calendario. Revisa la fecha de tu dispositivo.")
    with db() as conn:
        conn.execute("BEGIN IMMEDIATE")
        deleted = conn.execute("SELECT business FROM deleted_receipts WHERE id=?", (ident,)).fetchone()
        if deleted:
            if deleted["business"] != user["business"]:
                raise ClientError(409, "Ya existe un comprobante con ese identificador.")
            raise ClientError(410, "Este comprobante fue eliminado de Caja Clara.")
        existing = conn.execute("SELECT business,author,code,issued FROM receipts WHERE id=?", (ident,)).fetchone()
        if existing:
            if existing["business"] != user["business"] or existing["author"] != user["id"]:
                raise ClientError(409, "Ya existe un comprobante con ese identificador.")
            return http.json(200, {"id": ident, "code": existing["code"], "issued": existing["issued"]})
        reset = conn.execute("SELECT reset_at FROM receipt_resets WHERE business=?", (user["business"],)).fetchone()
        if reset and captured_at <= datetime.fromisoformat(reset["reset_at"]):
            raise ClientError(410, "Este comprobante se capturó antes del reinicio de la bodega.")
        if preset:
            claimed = conn.execute("INSERT OR IGNORE INTO demo_receipt_claims VALUES (?,?)",
                                   (user["business"], preset)).rowcount
            if not claimed:
                raise ClientError(409, "Esta boleta de prueba ya se usó.", code="demo_receipt_used")
        batch = None
        code = new_receipt_code(conn, ident)
        if replaces:
            source = conn.execute("SELECT business,status,batch,code,issued FROM receipts WHERE id=?", (replaces,)).fetchone()
            if not source and (reset or conn.execute("SELECT 1 FROM deleted_receipts WHERE id=? AND business=?",
                                                     (replaces, user["business"])).fetchone()):
                raise ClientError(410, "El comprobante original fue eliminado.")
            if not source or source["business"] != user["business"] or source["status"] != "observed":
                raise ClientError(409, "El comprobante original ya no está observado.")
            batch = source["batch"]
            code = source["code"]
            issued = source["issued"]
            conn.execute("DELETE FROM receipts WHERE id=?", (replaces,))
        conn.execute("INSERT INTO receipts(id,business,author,provider,number,amount,issued,kind,status,image,"
                     "note,created,batch,code,captured_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
                     (ident, user["business"], user["id"], provider, number, amount, issued, kind,
                      "sent" if batch else "draft", photo, "", created, batch, code, captured))
    http.json(201, {"id": ident, "code": code, "issued": issued})

def send_batch(http, user, data):
    ident = record_id(data.get("id"))
    month = period(data.get("period"))
    expected = data.get("receipt_ids")
    if expected is not None:
        if not isinstance(expected, list) or not expected:
            raise ClientError(400, "Selecciona los comprobantes que quieres enviar.")
        expected = {record_id(item) for item in expected}
    with db() as conn:
        conn.execute("BEGIN IMMEDIATE")
        old = conn.execute("SELECT * FROM batches WHERE id=?", (ident,)).fetchone()
        if old:
            if old["business"] != user["business"] or old["period"] != month:
                raise ClientError(409, "Ya existe un envío con ese identificador.")
            result = dict(old)
        else:
            args = (user["business"], month)
            pending = {row["id"] for row in conn.execute(
                "SELECT id FROM receipts WHERE business=? AND substr(issued,1,7)=? AND status='draft'", args)}
            if expected is not None and expected != pending:
                raise ClientError(409, "La lista de comprobantes cambió. Revísala y vuelve a confirmar.")
            count = len(pending)
            if not count:
                raise ClientError(409, "No hay comprobantes pendientes de envío en ese mes.")
            created = now()
            conn.execute("INSERT INTO batches VALUES(?,?,?,?,?)", (ident, *args, created, count))
            conn.execute("UPDATE receipts SET status='sent',batch=? WHERE business=? AND substr(issued,1,7)=? AND status='draft'",
                         (ident, *args))
            result = {"id": ident, "period": month, "count": count, "created": created}
    http.json(200, {"batch": result})
