"""Supabase REST and private Storage access with the current student's token."""
import json
import re
import uuid
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

import auth


class StorageError(Exception):
    pass


class StudentStore:
    def __init__(self, account_id, token):
        self.owner = str(uuid.UUID(account_id))
        self.token = token

    def request(self, path, method="GET", data=None, prefer="return=minimal", *, avatar=False):
        binary = isinstance(data, bytes)
        headers = {
            "apikey": auth.KEY,
            "Authorization": "Bearer " + self.token,
            "Content-Type": "application/octet-stream" if binary else "application/json",
            "Prefer": prefer,
        }
        if avatar and method == "POST":
            headers["x-upsert"] = "true"
            headers["cache-control"] = "max-age=0"
        if data is not None and not binary:
            data = json.dumps(data).encode()
        request = Request(auth.URL + path, method=method, headers=headers, data=data)
        try:
            with urlopen(request, timeout=15) as response:
                return json.loads(response.read() or b"null")
        except HTTPError as error:
            if avatar and method == "GET" and error.code in (400, 404):
                try:
                    detail = json.loads(error.read())
                except ValueError:
                    raise StorageError from error
                if str(detail.get("statusCode")) == "404" or detail.get("error") == "NoSuchKey":
                    return {"photo": ""}
            print("Supabase", method, error.code, flush=True)
            if error.code == 401:
                raise auth.AuthError(401, "expired") from error
            raise StorageError from error
        except (OSError, URLError, ValueError) as error:
            raise StorageError from error

    def avatar(self, photo=None, *, cover=False):
        filename = "cover" if cover else "avatar"
        path = f"aqyl-notes/{self.owner}/profile/{filename}.json"
        if photo is None:
            return self.request("/storage/v1/object/authenticated/" + path, avatar=True)
        self.request("/storage/v1/object/" + path, "POST", {"photo": photo}, avatar=True)
        return {"ok": True}

    def record(self, kind, payload):
        self.request("/rest/v1/aqyl_history", "POST", {"kind": kind, "payload": payload})

    def save(self, kind, payload):
        self.request("/rest/v1/aqyl_settings?on_conflict=user_id,kind", "POST",
                     {"user_id": self.owner, "kind": kind, "payload": payload},
                     "resolution=merge-duplicates,return=minimal")

    def read(self, kind):
        rows = self.request(f"/rest/v1/aqyl_settings?user_id=eq.{self.owner}&kind=eq.{kind}&select=payload")
        return rows[0]["payload"] if rows else {}

    def history(self):
        rows = self.request(f"/rest/v1/aqyl_history?user_id=eq.{self.owner}&select=kind,payload"
                            "&order=created_at.desc,id.desc&limit=200")
        messages, results, notes = [], [], []
        for row in reversed(rows):
            item = row["payload"]
            if row["kind"] == "chat":
                for role in ("user", "assistant"):
                    messages.append({"role": role, "text": item[role], "ts": item["ts"]})
            elif row["kind"] == "result":
                results.append(item)
            elif row["kind"] == "note":
                notes.append(item)
        return {"messages": messages[-200:], "results": results[-100:], "notes": notes[-20:]}

    def remove_files(self, keys):
        own_keys = [key for key in keys if re.fullmatch(self.owner + r"/[0-9a-f]{32}\.[a-z]+", key)]
        if own_keys:
            self.request("/storage/v1/object/aqyl-notes", "DELETE", {"prefixes": own_keys})

    def upload(self, filename, data, summary, timestamp):
        extension = filename.lower().split(".")[-1]
        key = f"{self.owner}/{uuid.uuid4().hex}.{extension}"
        self.request("/storage/v1/object/aqyl-notes/" + key, "POST", data)
        try:
            self.record("note", {"object_id": filename, "key": key, "summary": summary, "ts": timestamp})
        except StorageError:
            # A timeout can occur after a committed insert. Check before cleanup.
            saved = self.request(f"/rest/v1/aqyl_history?user_id=eq.{self.owner}&kind=eq.note"
                                 f"&payload->>key=eq.{key}&select=id")
            if not saved:
                self.remove_files([key])
                raise

    def clear(self):
        path = f"/rest/v1/aqyl_history?user_id=eq.{self.owner}"
        while True:
            rows = self.request(path + "&select=id,kind,payload&order=created_at.asc,id.asc&limit=100")
            if not rows:
                break
            self.remove_files([row["payload"]["key"] for row in rows if row["kind"] == "note"])
            ids = ",".join(str(uuid.UUID(row["id"])) for row in rows)
            self.request(path + f"&id=in.({ids})", "DELETE")
