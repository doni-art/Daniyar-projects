"""AQYL Mentor study tools and Gemini integration."""
import base64
import json
import os
import random
import re
import time
import urllib.error
import urllib.request
from datetime import date, datetime, timedelta, timezone

GEMINI_API_KEY = os.environ.get("GEMINI_API_KEY", "")
MODEL = os.environ.get("GEMINI_MODEL", "gemini-3.5-flash-lite")
AI_MODE = os.environ.get("AI_MODE", "auto")  # auto | gemini | offline
LLM_URL = "https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
MAX_TEXT = 12000
MAX_MSG = 2000

LANG_NAME = {"ru": "русском", "kk": "казахском", "en": "английском"}


# --------------------------------------------------------------------------
# helpers
# --------------------------------------------------------------------------
class ApiError(Exception):
    def __init__(self, status, message):
        super().__init__(message)
        self.status, self.message = status, message


def now_ms():
    return int(time.time() * 1000)


def clip(text, n):
    return (text or "").strip()[:n]


# --------------------------------------------------------------------------
# Gemini API
# --------------------------------------------------------------------------
class LlmUnavailable(Exception):
    pass


def ai_enabled():
    return AI_MODE != "offline" and bool(GEMINI_API_KEY)


def llm(system, messages, temperature=0.3, max_tokens=900, json_mode=False):
    """Call Gemini (generateContent). Raises LlmUnavailable when it can't be used.

    ``messages`` is a list of {"role": "user" | "assistant", "text": "..."};
    Gemini calls the assistant role "model", so it is mapped here.
    """
    if not ai_enabled():
        raise LlmUnavailable("offline mode or no API key")
    gen_cfg = {"temperature": temperature, "maxOutputTokens": max_tokens}
    if json_mode:
        gen_cfg["responseMimeType"] = "application/json"
    contents = [
        {"role": "model" if m["role"] == "assistant" else "user", "parts": [{"text": m["text"]}]}
        for m in messages
    ]

    # Thinking tokens count against maxOutputTokens, so keep them minimal for short
    # answers. The setting differs between model generations (2.5: thinkingBudget,
    # 3.x: thinkingLevel); if the model rejects it (HTTP 400) we retry without it.
    thinking = ({"thinkingConfig": {"thinkingLevel": "minimal"}} if MODEL.startswith("gemini-3")
                else {"thinkingConfig": {"thinkingBudget": 0}})
    last_err = None
    for extra in (thinking, {}):
        body = {
            "systemInstruction": {"parts": [{"text": system}]},
            "contents": contents,
            "generationConfig": {**gen_cfg, **extra},
        }
        req = urllib.request.Request(
            LLM_URL.format(model=MODEL),
            data=json.dumps(body).encode(),
            headers={"Content-Type": "application/json", "x-goog-api-key": GEMINI_API_KEY},
        )
        try:
            with urllib.request.urlopen(req, timeout=70 if json_mode else 25) as r:
                data = json.load(r)
            parts = data["candidates"][0]["content"]["parts"]
            text = "".join(p.get("text", "") for p in parts if not p.get("thought")).strip()
            if not text:
                raise ValueError("empty response")
            return text
        except urllib.error.HTTPError as e:
            # goes to the log: e.g. 400 "User location is not supported", 404 model, 429 quota
            print("GEMINI HTTP", e.code)
            last_err = LlmUnavailable(f"http {e.code}")
            if e.code != 400 or not extra:
                break  # only a 400 is worth retrying without thinkingConfig
        except (urllib.error.URLError, KeyError, IndexError, ValueError, TimeoutError) as e:
            last_err = LlmUnavailable(str(e))
            break
    raise last_err


# --------------------------------------------------------------------------
# Offline AI engine (works without any cloud credentials)
# --------------------------------------------------------------------------
KB = [
    (r"процесс|поток|thread|process",
     "**Процесс** — программа в памяти со своим адресным пространством. **Поток** — "
     "единица выполнения внутри процесса; потоки делят память, поэтому нужна синхронизация "
     "(mutex, semaphore). Переключение потоков дешевле переключения процессов.",
     "A **process** is a running program with its own address space. A **thread** is a unit of "
     "execution inside a process; threads share memory, so you need synchronisation "
     "(mutex, semaphore). Thread switches are cheaper than process switches."),
    (r"deadlock|взаимоблокир|тупик",
     "**Deadlock** возникает при 4 условиях Коффмана: взаимное исключение, удержание и ожидание, "
     "отсутствие вытеснения, циклическое ожидание. Уберите любое — и дедлока не будет "
     "(например, всегда захватывайте ресурсы в одном порядке).",
     "A **deadlock** needs all four Coffman conditions: mutual exclusion, hold-and-wait, no "
     "pre-emption, circular wait. Break any one — e.g. always lock resources in the same order."),
    (r"нормализ|normaliz|индекс|index|sql",
     "**Нормализация** убирает избыточность: 1НФ — атомарные значения, 2НФ — нет частичных "
     "зависимостей от ключа, 3НФ — нет транзитивных. **Индекс** (B-tree) ускоряет чтение, но "
     "замедляет запись и занимает место.",
     "**Normalisation** removes redundancy: 1NF atomic values, 2NF no partial key dependencies, "
     "3NF no transitive ones. An **index** (B-tree) speeds up reads but slows writes and costs space."),
    (r"osi|tcp|udp|сет[ьи]|network",
     "Модель **OSI**: физический, канальный, сетевой (IP), транспортный (TCP/UDP), сеансовый, "
     "представления, прикладной (HTTP). TCP — надёжный с подтверждениями, UDP — быстрый без гарантий.",
     "The **OSI** model: physical, data link, network (IP), transport (TCP/UDP), session, "
     "presentation, application (HTTP). TCP is reliable and ordered, UDP is fast with no guarantees."),
    (r"big ?o|сложност|алгоритм|complexity",
     "**O-нотация** описывает рост времени/памяти от размера входа: O(1) < O(log n) < O(n) < "
     "O(n log n) < O(n²). Бинарный поиск — O(log n), быстрая сортировка — O(n log n) в среднем.",
     "**Big-O** describes how time/memory grow with input size: O(1) < O(log n) < O(n) < "
     "O(n log n) < O(n²). Binary search is O(log n), quicksort is O(n log n) on average."),
    (r"faas|serverless|lambda|облак|cloud|terraform|iaas|paas",
     "**IaaS** — виртуальные машины, **PaaS** — платформа для кода, **FaaS/serverless** — "
     "функции, которые запускаются по событию и тарифицируются по вызовам. **Terraform** описывает "
     "инфраструктуру кодом (декларативно): `plan` показывает изменения, `apply` применяет их.",
     "**IaaS** gives you VMs, **PaaS** a platform for code, **FaaS/serverless** event-driven "
     "functions billed per call. **Terraform** describes infrastructure as code (declaratively): "
     "`plan` previews changes, `apply` performs them."),
    (r"git|коммит|merge|ветк",
     "Базовый цикл Git: `git switch -c feature` → правки → `git add -p` → `git commit -m \"...\"` → "
     "`git push` → pull request. Пишите коммиты в повелительном наклонении и маленькими порциями.",
     "Basic Git loop: `git switch -c feature` → edit → `git add -p` → `git commit -m \"...\"` → "
     "`git push` → pull request. Keep commits small and in the imperative mood."),
    (r"помодоро|pomodoro|концентр|учит|запомин|memor|study|focus|подготов",
     "Рабочая схема: **Pomodoro** 25/5, активное вспоминание (закрыть конспект и пересказать), "
     "**интервальные повторения** (1-3-7-14 дней) и сон перед экзаменом. Начинайте с самых "
     "сложных тем, пока голова свежая.",
     "A solid routine: **Pomodoro** 25/5, active recall (close the notes and retell), "
     "**spaced repetition** (1-3-7-14 days) and enough sleep before the exam. Start with the "
     "hardest topics while your head is fresh."),
]

STOP = set("это этот этой чтобы который которая которые также можно очень более если when which that "
           "with from have will this these there their about into than then such также между после "
           "перед через потому именно может быть были была были будет".split())


def offline_chat(message, lang):
    for pattern, ru, en in KB:
        if re.search(pattern, message, re.I):
            return en if lang == "en" else ru
    if lang == "en":
        return ("I'm running in offline mode, so I only know core CS topics (OS, databases, networks, "
                "algorithms, cloud, Git, study techniques). Try asking about one of them — or connect "
                "Gemini for open questions.")
    return ("Сейчас я работаю в офлайн-режиме и знаю базовые темы (ОС, БД, сети, алгоритмы, облака, Git, "
            "методики учёбы). Спросите про одну из них — или подключите Gemini для открытых вопросов.")


def sentences(text):
    parts = re.split(r"(?<=[.!?])\s+|\n+", text)
    return [p.strip() for p in parts if len(p.split()) >= 7]


def keyword_of(sentence):
    words = [w.strip(",.;:()«»\"'") for w in sentence.split()]
    cands = [w for w in words if len(w) >= 6 and w.lower() not in STOP and w.isalpha()]
    return max(cands, key=len) if cands else None


def offline_quiz(text, n):
    sents = sentences(text)
    if not sents:
        raise ApiError(400, "Слишком мало текста: нужно хотя бы несколько полных предложений.")
    pool = list({k.lower(): k for s in sents if (k := keyword_of(s))}.values())
    random.shuffle(sents)
    out = []
    for s in sents:
        key = keyword_of(s)
        if not key:
            continue
        distract = [w for w in pool if w.lower() != key.lower() and w[0].isupper() == key[0].isupper()]
        random.shuffle(distract)
        options = [key] + distract[:3]
        if len(options) < 3:
            continue
        random.shuffle(options)
        out.append({
            "question": re.sub(re.escape(key), "_____", s, count=1, flags=re.I),
            "options": options,
            "answer": options.index(key),
            "explain": s,
        })
        if len(out) >= n:
            break
    if not out:
        raise ApiError(400, "Не удалось составить вопросы из этого текста — добавьте больше деталей.")
    return out


def offline_summary(text):
    s = sentences(text)[:3]
    return " ".join(s) if s else clip(text, 300)


# --------------------------------------------------------------------------
# Text extraction from uploaded files (txt / md / pdf / docx / pptx)
# --------------------------------------------------------------------------
MAX_FILE = 2_000_000  # bytes; API Gateway caps a request body at ~3.5 MB (base64 adds 33 %)
TEXT_EXT = ("txt", "md", "csv")


def _xml_paragraphs(xml_bytes, para_tag, text_tag):
    """Collect paragraph texts from an OOXML part (docx: w:p/w:t, pptx: a:p/a:t)."""
    import xml.etree.ElementTree as ET
    out = []
    for p in ET.fromstring(xml_bytes).iter(para_tag):
        t = "".join(x.text or "" for x in p.iter(text_tag)).strip()
        if t:
            out.append(t)
    return out


def extract_text(filename, data):
    """Return plain text from a txt/md/csv/pdf/docx/pptx file given as bytes."""
    import io
    import zipfile
    ext = (filename or "").lower().rsplit(".", 1)[-1] if "." in (filename or "") else "txt"
    try:
        if ext in TEXT_EXT:
            return data.decode("utf-8", "ignore")
        if ext == "docx":
            ns = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"
            with zipfile.ZipFile(io.BytesIO(data)) as z:
                if sum(item.file_size for item in z.infolist()) > 32_000_000:
                    raise ApiError(413, "Документ слишком большой после распаковки")
                return "\n".join(_xml_paragraphs(z.read("word/document.xml"), ns + "p", ns + "t"))
        if ext == "pptx":
            ns = "{http://schemas.openxmlformats.org/drawingml/2006/main}"
            with zipfile.ZipFile(io.BytesIO(data)) as z:
                if sum(item.file_size for item in z.infolist()) > 32_000_000:
                    raise ApiError(413, "Документ слишком большой после распаковки")
                slides = sorted((n for n in z.namelist()
                                 if re.fullmatch(r"ppt/slides/slide\d+\.xml", n)),
                                key=lambda n: int(re.search(r"(\d+)\.xml", n).group(1)))
                return "\n".join(line for n in slides
                                  for line in _xml_paragraphs(z.read(n), ns + "p", ns + "t"))
        if ext == "pdf":
            try:
                from pypdf import PdfReader
            except ImportError:
                raise ApiError(501, "Для чтения PDF установите пакет pypdf (pip install pypdf)")
            return "\n".join((pg.extract_text() or "") for pg in PdfReader(io.BytesIO(data)).pages)
    except ApiError:
        raise
    except Exception as e:  # noqa: BLE001 — corrupted / encrypted file
        print("EXTRACT ERROR", ext, repr(e))
        raise ApiError(400, "Не удалось прочитать файл: он повреждён или защищён паролем.")
    if ext in ("doc", "ppt"):
        raise ApiError(400, "Старые форматы .doc/.ppt не поддерживаются — сохраните как .docx/.pptx.")
    raise ApiError(400, "Поддерживаются форматы: TXT, MD, PDF, DOCX, PPTX.")


def do_extract(body, store):
    try:
        data = base64.b64decode(body.get("data") or "", validate=False)
    except ValueError:
        raise ApiError(400, "Некорректные данные файла")
    if not data:
        raise ApiError(400, "Пустой файл")
    if len(data) > MAX_FILE:
        raise ApiError(413, "Файл больше 2 МБ")
    text = re.sub(r"[ \t]+", " ", extract_text(str(body.get("filename") or ""), data))
    text = re.sub(r"\n{3,}", "\n\n", text).strip()
    if len(text) < 20:
        raise ApiError(400, "В файле не найден текст (возможно, это скан — нужен текстовый PDF).")
    filename = str(body.get("filename", ""))[:255]
    if "." not in filename or filename.lower().split(".")[-1] not in {"docx","pptx","pdf","txt","md"}:
        raise ApiError(400, "Неподдерживаемый формат")
    store.upload(filename, data, offline_summary(text[:MAX_TEXT]), now_ms())
    return {"text": text[:MAX_TEXT], "truncated": len(text) > MAX_TEXT, "chars": len(text)}


# --------------------------------------------------------------------------
# Business logic
# --------------------------------------------------------------------------
def do_chat(body, store):
    msg = clip(body.get("message"), MAX_MSG)
    if not msg:
        raise ApiError(400, "Пустое сообщение")
    lang = body.get("lang", "ru") if body.get("lang") in LANG_NAME else "ru"
    history = [m for m in (body.get("history") or [])[-8:]
               if m.get("role") in ("user", "assistant") and isinstance(m.get("text"), str)]
    history = [{"role": m["role"], "text": clip(m["text"], MAX_MSG)} for m in history]
    system = (
        f"Ты — AQYL Mentor, дружелюбный AI-помощник для студентов IT-специальностей. Отвечай на "
        f"{LANG_NAME[lang]} языке, кратко и по делу, с примерами. Форматирование: **жирный**, "
        f"списки через дефис, код в `обратных кавычках`. Если не уверен — так и скажи."
    )
    source = "gemini"
    try:
        answer = llm(system, history + [{"role": "user", "text": msg}])
    except LlmUnavailable:
        answer, source = offline_chat(msg, lang), "offline"
    store.record("chat", {"ts": now_ms(), "user": msg, "assistant": answer})
    return {"answer": answer, "source": source}


def parse_quiz_json(raw, n):
    m = re.search(r"\[.*\]", raw, re.S)
    if not m:
        raise ValueError("no json")
    items = json.loads(m.group(0))
    out = []
    for it in items[:n]:
        opts = [str(o) for o in it["options"]][:4]
        ans = int(it["answer"])
        if len(opts) < 3 or not 0 <= ans < len(opts):
            continue
        out.append({"question": str(it["question"]), "options": opts, "answer": ans,
                    "explain": str(it.get("explain", ""))})
    if not out:
        raise ValueError("empty")
    return out


def do_quiz(body):
    text = clip(body.get("text"), MAX_TEXT)
    if len(text) < 80:
        raise ApiError(400, "Вставьте конспект подлиннее (минимум пару абзацев).")
    n = max(1, min(int(body.get("count") or 5), 30))
    lang = body.get("lang", "ru") if body.get("lang") in LANG_NAME else "ru"
    system = (
        "Ты составляешь тесты по конспекту. Верни ТОЛЬКО JSON-массив объектов вида "
        f'{{"question": "...", "options": ["a","b","c","d"], "answer": 0, "explain": "..."}} '
        f"на {LANG_NAME[lang]} языке. answer — индекс верного варианта (0-3). Без пояснений вне JSON. "
        "Все вопросы должны различаться. Используй задания на применение понятий из текста. "
        "Дай четыре разных варианта ответа, один верный. Объяснение — одно короткое предложение."
    )
    questions, seen = [], set()
    started = time.monotonic()
    for _ in range(2):
        remaining = n - len(questions)
        if not remaining or time.monotonic() - started > 28:
            break
        prompt = text
        if questions:
            prompt += "\nНе повторяй эти вопросы:\n" + "\n".join(q["question"] for q in questions)
        try:
            raw = llm(system + f" Верни ровно {remaining} вопросов.",
                      [{"role": "user", "text": prompt}], temperature=0.4,
                      max_tokens=max(1800, remaining * 350), json_mode=True)
            for q in parse_quiz_json(raw, remaining):
                key = " ".join(q["question"].casefold().split()).strip(" ?.!")
                choices = {s.strip().casefold() for s in q["options"]}
                if key and key not in seen and len(choices) == 4 and "" not in choices:
                    seen.add(key)
                    questions.append(q)
        except LlmUnavailable:
            break
        except (ValueError, KeyError, TypeError):
            continue
    if questions:
        return {"questions": questions, "source": "gemini"}
    return {"questions": offline_quiz(text, n), "source": "offline"}


def do_plan(body):
    exams = []
    for e in (body.get("exams") or [])[:12]:
        try:
            d = datetime.strptime(str(e["date"]), "%Y-%m-%d").date()
        except (KeyError, ValueError):
            raise ApiError(400, "Некорректная дата экзамена (нужен формат ГГГГ-ММ-ДД)")
        exams.append({"name": clip(e.get("name"), 60) or "Экзамен", "date": d,
                      "diff": max(1, min(int(e.get("difficulty") or 3), 5))})
    if len({e["name"] for e in exams}) != len(exams):
        raise ApiError(400, "Укажи разные названия экзаменов")
    if not exams:
        raise ApiError(400, "Добавьте хотя бы один экзамен")
    hours = max(1.0, min(float(body.get("hours") or 4), 12.0))
    today = date.today()
    last = max(e["date"] for e in exams)
    if last <= today:
        raise ApiError(400, "Все даты экзаменов уже прошли")
    if (last - today).days > 366:
        raise ApiError(400, "Выбери экзамены на ближайший год")
    days, totals = [], {e["name"]: 0.0 for e in exams}
    d = today
    while d < last:
        active = [e for e in exams if e["date"] > d]
        weights = {e["name"]: e["diff"] * (1 + 3 / max(1, (e["date"] - d).days)) for e in active}
        wsum = sum(weights.values())
        blocks = []
        for e in active:
            h = round(hours * weights[e["name"]] / wsum * 2) / 2  # шаг 0.5 ч
            if h > 0:
                blocks.append({"subject": e["name"], "hours": h})

        rest = d.weekday() == 6  # воскресенье — облегчённый день
        if rest:
            for b in blocks:
                b["hours"] = round(b["hours"]) / 2  # вдвое меньше, шаг 0.5 ч
        for block in blocks:
            totals[block["subject"]] += block["hours"]
        days.append({"date": d.isoformat(), "blocks": [b for b in blocks if b["hours"] > 0],
                     "exam": [e["name"] for e in exams if e["date"] == d + timedelta(days=1)]})
        d += timedelta(days=1)
    return {"days": days, "totals": totals,
            "exams": [{"name": e["name"], "date": e["date"].isoformat()} for e in exams]}


def compute_stats(data):
    msgs, results = data["messages"], data["results"]
    stamps = [m["ts"] for m in msgs if m["role"] == "user"] + [r["ts"] for r in results]
    days = {datetime.fromtimestamp(t / 1000, timezone.utc).date() for t in stamps}
    today = datetime.now(timezone.utc).date()
    cur = today if today in days else today - timedelta(days=1)
    streak = 0
    while cur in days:
        streak += 1
        cur -= timedelta(days=1)
    week = []
    for i in range(6, -1, -1):
        day = today - timedelta(days=i)
        week.append(sum(1 for t in stamps
                        if datetime.fromtimestamp(t / 1000, timezone.utc).date() == day))
    total = sum(r["total"] for r in results)
    score = sum(r["score"] for r in results)
    return {
        "streak": streak,
        "quizzes": len(results),
        "avg": round(score / total * 100) if total else 0,
        "questions": len([m for m in msgs if m["role"] == "user"]),
        "week": week,
    }
