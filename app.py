"""Azure App Service entry point for AQYL Mentor."""

import base64
import json
import mimetypes
import auth
from http import HTTPStatus
from pathlib import Path

import mentor_backend as mentor
from database import StudentStore, StorageError

FRONTEND = Path(__file__).resolve().parent / "frontend"
STATIC_FILES = {
    "/": "index.html",
    "/index.html": "index.html",
    "/css/app.css": "css/app.css",
    "/js/app.js": "js/app.js",
    "/js/i18n.js": "js/i18n.js",
}
MAX_REQUEST_BYTES = 2_750_000


def send(start_response, status, body, headers, method):
    start_response(
        f"{status} {HTTPStatus(status).phrase}",
        [*headers, ("Content-Length", str(len(body))), ("X-Content-Type-Options", "nosniff")],
    )
    return [] if method == "HEAD" else [body]


def api_error(start_response, status, message, method):
    body = json.dumps({"error": message}, ensure_ascii=False).encode("utf-8")
    return send(start_response, status, body, [
        ("Content-Type", "application/json; charset=utf-8"),
        ("Cache-Control", "no-store"),
    ], method)


def serve_api(environ, start_response, path, method):
    if environ.get("HTTP_SEC_FETCH_SITE") in {"cross-site", "same-site"}:
        return api_error(start_response, 403, "Запрос с другого сайта отклонён.", method)
    if method not in {"GET", "POST", "DELETE"}:
        return api_error(start_response, 405, "Метод не поддерживается.", method)
    body = {}
    if method == "POST":
        if environ.get("CONTENT_TYPE", "").partition(";")[0].strip().lower() != "application/json":
            return api_error(start_response, 415, "Ожидается application/json.", method)
        try:
            size = int(environ.get("CONTENT_LENGTH") or "0")
        except ValueError:
            return api_error(start_response, 400, "Некорректный размер запроса.", method)
        if size < 0 or size > MAX_REQUEST_BYTES:
            return api_error(start_response, 413, "Запрос слишком большой.", method)
        try:
            body = json.loads(environ["wsgi.input"].read(size).decode("utf-8"))
            if not isinstance(body, dict):
                raise ValueError
        except ValueError:
            return api_error(start_response, 400, "Ожидается объект JSON.", method)
    headers = [("Content-Type", "application/json"), ("Cache-Control", "no-store")]
    try:
        actions = {"signup", "login", "verify", "resend", "logout", "recover", "reset"}
        action = path.removeprefix("/api/auth/")
        if path.startswith("/api/auth/") and action in actions and method == "POST":
            data, extra = auth.authenticate(action, body)
            return send(start_response, 200, json.dumps(data).encode(), headers + extra, method)
        if path == "/api/health" and method == "GET":
            data = {"status": "ok", "ai": "gemini" if mentor.ai_enabled() else "offline",
                    "auth_configured": bool(auth.URL and auth.KEY)}
        else:
            token = auth.access_token(environ)
            user = auth.provider("user", token=token)
            account = auth.profile(user)
            if path in ("/api/auth/name", "/api/auth/password") and method == "POST":
                data, extra = auth.update_account(action, body, user, token)
                return send(start_response, 200, json.dumps(data).encode(), headers + extra, method)
            store = StudentStore(account["id"], token)
            if path == "/api/auth/me" and method == "GET":
                data = account
            else:
                data = study_request(path, method, body, store)
        return send(start_response, 200, json.dumps(data).encode(), headers, method)
    except auth.AuthError as error:
        return api_error(start_response, error.status, error.code, method)
    except mentor.ApiError as error:
        return api_error(start_response, error.status, error.message, method)
    except StorageError:
        return api_error(start_response, 503, "Ошибка Supabase. Проверь подключение и повтори попытку.", method)
    except (ValueError, TypeError, AttributeError, KeyError, OverflowError):
        return api_error(start_response, 400, "Проверь введённые данные.", method)


def study_request(path, method, body, store):
    if path in ("/api/avatar", "/api/cover") and method in ("GET", "POST"):
        cover = path == "/api/cover"
        if method == "GET":
            return store.avatar(cover=cover)
        photo = body.get("photo")
        prefix = "data:image/jpeg;base64,"
        if not isinstance(photo, str) or len(photo) > (950000 if cover else 220000):
            raise ValueError
        if cover and photo in ("space", "almaty", "astana", "aurora", "ocean", "dunes"):
            return store.avatar(photo, cover=True)
        if photo:
            if not photo.startswith(prefix):
                raise ValueError
            raw = base64.b64decode(photo[len(prefix):], validate=True)
            if not raw.startswith(bytes.fromhex("ffd8ff")) or not raw.endswith(bytes.fromhex("ffd9")):
                raise ValueError
        return store.avatar(photo, cover=cover)
    if method == "GET":
        if path in {"/api/gpa", "/api/plan"}:
            return store.read(path.split("/")[-1])
        if path == "/api/history":
            return store.history()
        if path == "/api/stats":
            return mentor.compute_stats(store.history())
    if method == "DELETE" and path == "/api/history":
        store.clear()
        return {"ok": True}
    if method == "POST":
        if path == "/api/chat":
            return mentor.do_chat(body, store)
        if path == "/api/quiz":
            return mentor.do_quiz(body)
        if path == "/api/extract":
            return mentor.do_extract(body, store)
        if path == "/api/plan":
            plan = mentor.do_plan(body)
            store.save("plan", {"exams": body["exams"][:12], "hours": float(body["hours"]), "plan": plan})
            return plan
        if path == "/api/gpa":
            rows = [{"n": str(row["n"])[:160], "c": int(row["c"]), "s": float(row["s"])}
                    for row in body["rows"]]
            target, rem = float(body["target"]), int(body["rem"])
            if len(rows) > 200 or not 0 <= target <= 4 or not 1 <= rem <= 200:
                raise mentor.ApiError(400, "Проверь цель GPA и количество кредитов.")
            if any(not 1 <= row["c"] <= 30 or not 0 <= row["s"] <= 100 for row in rows):
                raise mentor.ApiError(400, "Проверь кредиты и оценки.")
            store.save("gpa", {"rows": rows, "target": target, "rem": rem})
            return {"ok": True}
        if path == "/api/result":
            score, total = int(body["score"]), int(body["total"])
            if not 0 <= score <= total <= 50 or not total:
                raise mentor.ApiError(400, "Проверь результат.")
            store.record("result", {"ts": mentor.now_ms(), "topic": mentor.clip(body.get("topic"), 80),
                                    "score": score, "total": total})
            return {"ok": True}
    raise mentor.ApiError(404, "Маршрут не найден")


def app(environ, start_response):
    path = environ.get("PATH_INFO", "/")
    method = environ["REQUEST_METHOD"]
    if path.startswith("/api/"):
        return serve_api(environ, start_response, path, method)
    if method in {"GET", "HEAD"} and path in STATIC_FILES:
        file = FRONTEND / STATIC_FILES[path]
        content_type = mimetypes.guess_type(file)[0] or "application/octet-stream"
        headers = []
        headers.extend([
            ("Content-Type", f"{content_type}; charset=utf-8"),
            ("Cache-Control", "no-store" if file.suffix == ".html" else "no-cache"),
        ])
        return send(start_response, 200, file.read_bytes(), headers, method)
    return api_error(start_response, 404, "Страница не найдена.", method)
