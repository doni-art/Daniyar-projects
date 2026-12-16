"""Supabase Auth REST client. Only verified identities reach the student API."""
import json
import os
import re
import uuid
from http.cookies import CookieError, SimpleCookie
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

URL = os.getenv("SUPABASE_URL", "").rstrip("/")
KEY = os.getenv("SUPABASE_PUBLISHABLE_KEY", "")
COOKIE = "__Host-aqyl"
OPTIONS = "Path=/; HttpOnly; Secure; SameSite=Lax"


class AuthError(Exception):
    def __init__(self, status, code):
        self.status = status
        self.code = code


def provider(path, data=None, token=None, method=None):
    if not URL.startswith("https://") or not KEY:
        raise AuthError(503, "setup")
    headers = {"apikey": KEY, "Content-Type": "application/json"}
    if token:
        headers["Authorization"] = "Bearer " + token
    request = Request(URL + "/auth/v1/" + path,
                      data=json.dumps(data).encode() if data is not None else None,
                      headers=headers, method=method)
    try:
        with urlopen(request, timeout=12) as response:
            return json.loads(response.read() or b"{}")
    except HTTPError as error:
        if error.code == 429:
            raise AuthError(429, "limit") from error
        if error.code >= 500:
            raise AuthError(503, "unavailable") from error
        if path == "user" and method == "PUT":
            raise AuthError(400, "reset_error") from error
        if path == "user":
            raise AuthError(401, "expired") from error
        if path == "token?grant_type=password":
            raise AuthError(400, "credentials") from error
        if path == "signup":
            raise AuthError(400, "signup_error") from error
        raise AuthError(400, "invalid" if path == "verify" else "delivery") from error
    except (URLError, OSError, ValueError) as error:
        raise AuthError(503, "unavailable") from error


def access_token(environ):
    cookies = SimpleCookie()
    try:
        cookies.load(environ.get("HTTP_COOKIE", ""))
    except CookieError:
        raise AuthError(401, "expired")
    cookie = cookies.get(COOKIE)
    if not cookie or not re.fullmatch(r"[A-Za-z0-9_.-]{20,4096}", cookie.value):
        raise AuthError(401, "expired")
    return cookie.value


def profile(user):
    if user.get("email_confirmed_at") and user.get("email"):
        name = user["email"].split("@")[0]
    else:
        raise AuthError(401, "expired")
    custom = (user.get("user_metadata") or {}).get("aqyl_name")
    if isinstance(custom, str) and 0 < len(custom.strip()) <= 50 and custom.isprintable():
        name = custom.strip()
    return {"id": uuid.UUID(user["id"]).hex, "name": name}


def update_account(action, body, user, token):
    if action == "name":
        name = body.get("name")
        if not isinstance(name, str) or not 1 <= len(name.strip()) <= 50 or not name.isprintable():
            raise AuthError(400, "invalidName")
        provider("user", {"data": {"aqyl_name": name.strip()}}, token=token, method="PUT")
        return {"name": name.strip()}, []
    current, new = body.get("current"), body.get("password")
    if not isinstance(current, str) or not 1 <= len(current) <= 1024:
        raise AuthError(400, "credentials")
    if not isinstance(new, str) or not 8 <= len(new) <= 1024:
        raise AuthError(400, "minimum")
    if new == current:
        raise AuthError(400, "different")
    verified = provider("token?grant_type=password", {"email": user["email"], "password": current})
    if not verified.get("access_token") or verified.get("user", {}).get("id") != user["id"]:
        raise AuthError(400, "credentials")
    provider("user", {"password": new, "current_password": current},
             token=verified["access_token"], method="PUT")
    return authenticate("logout", {})


def authenticate(action, body):
    if action == "logout":
        return {"ok": True}, [("Set-Cookie", f"{COOKIE}=; {OPTIONS}; Max-Age=0")]
    email = str(body.get("email", "")).strip()
    if len(email) > 254 or not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", email):
        raise AuthError(400, "address")
    if action == "recover":
        provider("recover", {"email": email})
        return {"ok": True}, []
    if action == "reset":
        code = body.get("code", "")
        password = body.get("password", "")
        if not isinstance(code, str) or not re.fullmatch(r"[0-9]{6}", code):
            raise AuthError(400, "invalid")
        if not isinstance(password, str) or not 8 <= len(password) <= 1024:
            raise AuthError(400, "minimum")
        result = provider("verify", {"email": email, "type": "recovery", "token": code})
        if not result.get("access_token"):
            raise AuthError(400, "invalid")
        provider("user", {"password": password}, token=result["access_token"], method="PUT")
        return {"ok": True}, []
    if action == "resend":
        provider("resend", {"email": email, "type": "signup"})
        return {"ok": True}, []
    if action == "verify":
        code = body.get("code")
        if not isinstance(code, str) or not re.fullmatch(r"[0-9]{6}", code):
            raise AuthError(400, "invalid")
        verified = provider("verify", {"email": email, "type": "signup", "token": code})
        if not verified.get("user", {}).get("email_confirmed_at"):
            raise AuthError(400, "invalid")
        return {"ok": True}, []

    password = body.get("password")
    if not isinstance(password, str) or not password or len(password) > 1024:
        raise AuthError(400, "credentials")
    credentials = {"email": email, "password": password}
    if action == "signup":
        if len(password) < 8:
            raise AuthError(400, "minimum")
        result = provider("signup", credentials)
        if result.get("access_token"):
            raise AuthError(503, "setup")
        return {"ok": True}, []
    if action != "login":
        raise AuthError(404, "invalid")
    result = provider("token?grant_type=password", credentials)
    if not result.get("access_token") or not result.get("user"):
        raise AuthError(400, "credentials")
    account = profile(result["user"])
    ttl = min(int(result.get("expires_in", 3600)), 3600)
    cookie = f"{COOKIE}={result['access_token']}; {OPTIONS}; Max-Age={ttl}"
    return account, [("Set-Cookie", cookie)]
