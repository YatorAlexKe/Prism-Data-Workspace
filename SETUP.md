# Setup Guide

## Docker (quickest)

Needs [Docker](https://docs.docker.com/get-docker/) with Compose, about 10 GB of free disk space, and about 6 GB of RAM for the default model.

```bash
docker compose up --build -d
```

Open **http://localhost:8000**. The first run also downloads the model (~4.7 GB); until it finishes, Prism says the model isn't installed. Follow the download with `docker compose logs -f ollama-pull`.

| Task | Command |
|------|---------|
| Stop | `docker compose down` |
| Use the lighter model | `PRISM_OLLAMA_MODEL=llama3.2 docker compose up -d` |
| Install another model | `docker compose exec ollama ollama pull llama3.2` |
| Update after pulling new code | `docker compose up --build -d` |

- Imported data and the encryption key live in the `prism-data` Docker volume, and models live in `ollama-models`. `docker compose down` keeps both; `docker compose down -v` **deletes both**.
- Data from a non-Docker install isn't copied over, so import it again or copy `database/` into the volume.
- To reach a MySQL server on the host machine, use the host `host.docker.internal`. Inside Docker this counts as another machine, so the server must offer TLS.
- Google Sheets reads its key from `credentials/service_account.json`.

## What stays on your machine

With Ollama as the provider, your questions and data stay on your machine, and the app needs no internet connection once the model is downloaded. Prism only goes online when you choose to: downloading a model, using OpenAI or Anthropic, importing from a URL or Google Sheets, or connecting to a remote database.

---

## Manual Setup

### Prerequisites

| Tool | Version | Download |
|------|---------|----------|
| Python | 3.10+ | https://python.org |
| Node.js | 18+ | https://nodejs.org |
| Ollama | Latest | https://ollama.com/download |

---

## Installation

### 1. Backend

```bash
cd backend
python -m venv venv

# Activate (Windows)
venv\Scripts\activate.bat

# Activate (Mac/Linux)
source venv/bin/activate

# Install — always use venv Python
venv\Scripts\python.exe -m pip install -r requirements.txt   # Windows
venv/bin/python -m pip install -r requirements.txt           # Mac/Linux
```

### 2. Frontend

```bash
cd frontend
npm install
npm run build
```

> Re-run `npm run build` after any frontend changes.

### 3. LLM Setup

**Option A — Ollama (free, local, recommended)**
```bash
ollama pull qwen2.5-coder:7b     # default model: most accurate (~4.7 GB download, ~6 GB RAM)
ollama pull llama3.2             # optional: lighter (~2 GB) for machines with less RAM
# Ollama starts automatically on localhost:11434
```

Switch models any time from the model picker in the top bar; it lists the models
Ollama has installed. To change the server's default, set `PRISM_OLLAMA_MODEL`
(e.g. `PRISM_OLLAMA_MODEL=llama3.2`). Accuracy for each model can be measured
with `backend/evals` (qwen2.5-coder:7b 98%, llama3.2 91% on the bundled questions).

To keep models off a full system drive, set `OLLAMA_MODELS` to another folder
(e.g. `D:\Ollama\models`) and restart Ollama before pulling.

**Option B — OpenAI**
```bash
export OPENAI_API_KEY=sk-...
```

**Option C — Anthropic**
```bash
export ANTHROPIC_API_KEY=sk-ant-...
```

---

## Running Prism

```bash
cd backend

# Windows
venv\Scripts\python.exe -m uvicorn main:app --reload --port 8000

# Mac/Linux
venv/bin/python -m uvicorn main:app --reload --port 8000
```

Open **http://localhost:8000**

---

## Google Sheets Setup

1. Go to [Google Cloud Console](https://console.cloud.google.com)
2. Create project → Enable **Google Sheets API** and **Google Drive API**
3. Create **Service Account** → Download JSON key
4. Save key as `credentials/service_account.json`
5. Share your Google Sheet with the service account email

See [Google Sheets Guide](GOOGLE_SHEETS.md) for full details.

---

## MySQL Setup

Create a read-only user for Prism:

```sql
CREATE USER 'prism_user'@'localhost'
IDENTIFIED WITH mysql_native_password BY 'your_strong_password';

GRANT SELECT ON your_database.* TO 'prism_user'@'localhost';
FLUSH PRIVILEGES;
```

See [MySQL Guide](MYSQL.md) for full details.
