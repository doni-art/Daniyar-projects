# Daniyar projects

## AQYL Mentor

[Open the live app](https://aqyl-mentor-daniyar-ctfja8fdd4fxfnew.westus3-01.azurewebsites.net/) · [Database schema](supabase.sql) · [Tests](test_app.py)

AQYL Mentor helps students turn lecture notes into practice questions, plan revision around exam dates and track grades. The interface supports **Kazakh, Russian and English** in light and dark themes.

[Описание проекта на русском языке (Word)](docs/AQYL-Mentor.docx)

### Student profile

Select your initial or photo in the header to open your profile. View your saved GPA, target and five recent activities. Change your display name, upload a photo, select one of six animated covers or upload your own. The browser crops and compresses images before saving them to private Supabase Storage. Password changes require the current password and a new sign-in.

On phones, navigation moves to the bottom and courses and exams appear as individual cards.

### From notes to a practice quiz

1. Paste notes or upload a text-based PDF, DOCX, PPTX, TXT or Markdown file.
2. Choose 3–30 questions. Gemini generates multiple-choice questions with explanations. If it is unavailable, a local generator builds gap-fill questions from the text. Short notes can yield fewer questions.
3. Check each answer, finish the quiz and revisit the score in History.

The tutor saves questions and replies together. The exam planner allocates daily study time by deadline and difficulty and exports an iCalendar file. The GPA calculator uses course credits to estimate the grades needed to reach a target.

### Architecture

| Layer | Implementation |
| --- | --- |
| Browser | [Vanilla JavaScript](frontend/js/app.js), HTML and CSS, no build step |
| API | [Python WSGI](app.py) and Gunicorn on Azure App Service |
| Study tools | [Gemini and local algorithms](mentor_backend.py) |
| Identity | [Supabase Auth](auth.py), email codes and an HTTP-only session cookie |
| Persistence | [PostgreSQL and private file storage](database.py) with per-user access policies |

Study files are limited to 2 MB. Profile images accept JPEG, PNG and WebP up to 10 MB. Quiz generation uses up to 12,000 characters. Questions and study text can be sent to Gemini. Use non-sensitive study material. The history deletion action removes saved conversations, quiz results and uploaded notes for the signed-in account.

### Run locally

Use Python 3.12. From the repository root, run the following in a POSIX shell.

```sh
python3 -m venv .venv
. .venv/bin/activate
python -m pip install -r requirements.txt
python -m unittest -v
sh startup.sh
```

Open http://localhost:8000 for the sign-in screen. The tests use local fixtures and require no cloud credentials. To sign in, configure Supabase before starting the server. Use HTTPS for deployed sessions.

### Connect the services

1. In a fresh Supabase project, run [supabase.sql](supabase.sql) in SQL Editor. It creates two tables, access policies and the private aqyl-notes bucket.
2. Enable email sign-up and email confirmation. Set the minimum password length to 8, email code length to 6 and expiry to 300 seconds. Configure SMTP and include `{{ .Token }}` in both confirmation and recovery emails. Set the Site URL to your deployment URL.
3. Set these environment variables in your shell or hosting service. Keep credentials out of Git. The app reads the process environment directly.

| Variable | Purpose |
| --- | --- |
| `SUPABASE_URL` | Project URL |
| `SUPABASE_PUBLISHABLE_KEY` | Publishable key. The server uses each student's token for database access. |
| `GEMINI_API_KEY` | Server-side key for AI features |
| `GEMINI_MODEL` | Optional model override |
| `AI_MODE` | Set to `offline` to use local study tools without Gemini |

### Deploy on Azure

Use a Linux Python App Service with HTTPS enabled. Set the variables above and `SCM_DO_BUILD_DURING_DEPLOYMENT=true`. Set the startup command to `sh startup.sh`. Deploy the repository contents with `app.py` at the archive root.

Check `GET /api/health` for server status and configuration. To verify the integrations, sign in, ask the tutor a question and reload History. A health response alone does not test email delivery or Gemini availability.
