# 🌌 Nexus Project Manager (Antigravity PM)

[![Python Version](https://img.shields.io/badge/python-3.11%2B-blue?logo=python&logoColor=white)](https://www.python.org/)
[![Database](https://img.shields.io/badge/sqlite-3-003B57?logo=sqlite&logoColor=white)](https://www.sqlite.org/)
[![Docker Compose](https://img.shields.io/badge/docker-compose-2496ED?logo=docker&logoColor=white)](https://www.docker.com/)
[![Security Grade](https://img.shields.io/badge/security-PBKDF2--600k-green?logo=keybase&logoColor=white)](#security-architecture)
[![License](https://img.shields.io/badge/license-MIT-purple)](#)

Welcome to **Nexus Project Manager**, an enterprise-grade, highly secure, template-driven relational workspace for Agile teams. Engineered with standard Python libraries and standard browser JavaScript ES6, Nexus delivers a self-contained, light, and robust experience without external runtime packaging dependencies.

Nexus perfectly balances sophisticated features—like drag-and-drop Kanban boards, nested wiki document hierarchies, slash-command formatters, and global query searches—with **advanced security controls** designed to mitigate timing attacks and username enumeration.

---

## 🚀 Key Features

- **🔒 Hardened Authentication**: Powered by PBKDF2 hashing with **600,000 iterations**, constant-time byte comparisons via `hmac.compare_digest`, and dummy signature checks to neutralize timing-based user enumeration.
- **🛡️ Secure Sessions**: Expiring, cryptographically random, database-backed sessions bound to `HttpOnly` and `SameSite=Lax` cookie flags.
- **📋 Template-Driven Workspaces**: Define customized project parameter schemas (e.g. Sprint cycle, QA Lead, Budget, launch dates) in a strict JSON schema array format and edit fields in real-time.
- **📊 Interactive Kanban Boards**: Drag-and-drop projects and tasks across columns, filter card views dynamically by custom tag labels, and visually inspect priority level indicators.
- **📝 Hierarchical Wiki & Docs**: Write documentation in Markdown. Embed relation check task cards via bracket syntax (`[[Task:<id>]]`). Organize pages dynamically in collapsible nested parent-child trees.
- **⚡ Autocomplete Slash Commands**: Boost editor productivity inside descriptions or comment threads by typing `/` to summon rapid markdown formatters (headings, checklists) or insert task references.
- **🔍 Instant Global Search**: Wildcard searching indices to query projects, task cards, and wiki pages instantly.
- **✅ Subtasks & Checklists**: Create individual tasks carrying interactive check progress indicators and automatic progress bar computations.

---

## 📐 System & Security Architecture

Nexus is structured to process HTTP REST queries synchronously while storing records in an optimized, transactional SQLite database file. Below is the request validation pipeline detailing the **Timing Attack Mitigation Flow** inside the authentication system.

```mermaid
sequenceDiagram
    autonumber
    actor Client as Web Browser Client
    participant Server as HTTP Server (APIHandler)
    participant DB as SQLite Store

    Client->>Server: POST /api/auth/login { username, password }
    Note over Server: Query matching user profile from database
    Server->>DB: SELECT * FROM users WHERE username = ?
    alt User Record Found
        DB-->>Server: Return User Hash (PBKDF2 Signature)
        Note over Server: verify_password runs PBKDF2 (600,000 iterations)<br/>with user's database salt & hash
    else User Record NOT Found
        DB-->>Server: Return NULL
        Note over Server: verify_password substitutes stored hash<br/>with DUMMY_SIGNATURE<br/>Runs identical PBKDF2 iterations to balance latency
    end
    Note over Server: Execute constant-time comparison<br/>via hmac.compare_digest
    alt Authentication Valid
        Server->>DB: INSERT INTO sessions { token, user_id, expires_at }
        Server-->>Client: 200 OK + Set-Cookie (session_id; HttpOnly; SameSite=Lax)
    else Authentication Invalid
        Server-->>Client: 401 Unauthorized (Same computational latency!)
    end
```

---

## 🛠️ Installation & Getting Started

Nexus supports both direct **local deployments** and fully **containerized orchestrations** utilizing Docker.

### Option A: Local Setup (Developer Mode)

#### Prerequisites
- **Python 3.11 or later** installed.
- SQLite3 CLI (Optional, for database inspection).

#### 1. Setup Your Directory
Clone or navigate to the workspace directory:
```powershell
cd "c:\Users\jbegovich\Lessons Learned"
```

#### 2. Run the Server
Nexus requires zero external pip library dependencies to run! Start the HTTP server directly:
```powershell
# Set optional configurations
$env:PORT="8003"
$env:NEXUS_DB_PATH="database.db"

# Start the application
python server/app.py
```
*The database file `database.db` will be initialized automatically in the `server` directory.*

#### 3. Access the Client
Open your browser and navigate to:
```url
http://localhost:8003
```
You will be greeted with the Glassmorphic Authentication interface. Register a new user to access the main dashboard.

---

### Option B: Containerized Setup (Docker & Docker Compose)

Deploy Nexus instantly as a self-contained, isolated environment with data persistence volumes.

#### Prerequisites
- **Docker** and **Docker Compose** installed and running on your host system.

#### 1. Start the Environment
From the workspace root directory, run:
```bash
docker compose up -d --build
```
This command builds the multi-stage client and Python runner environment, exposes port `8003`, and registers a named data volume (`nexus-pm-database`) for persistence.

#### 2. Verify Containers
Verify that the containers are healthy and running:
```bash
docker ps
```

#### 3. Stop the Containers
To stop the application services without losing your database persistence data, run:
```bash
docker compose down
```

---

## 🔒 Security Architecture Deep Dive

Nexus implements rigorous cryptography principles to defend against common attack vectors:

### 1. Timing-Attack Username Enumeration Mitigation
In standard authentication flows, checking password correctness for a non-existent user takes far less time than computing a dense cryptographic hash for an existing user. Attackers exploit this latency variance to discover valid usernames on a system.

**Nexus neutralizes this vector by:**
- Initializing a static `DUMMY_SIGNATURE` which mimics a valid PBKDF2 signature.
- If a queried username is not found in the SQLite registry, the backend immediately swaps `stored_signature = DUMMY_SIGNATURE` and proceeds to compute the PBKDF2 cycle.
- Computing 600,000 iterations for *every* attempt guarantees that response times remain mathematically indistinguishable.

### 2. Constant-Time Hash Comparisons
Standard string comparisons stop checking bytes at the first mismatch, leaking timing data. Nexus employs Python’s `hmac.compare_digest()` to compare hashes in strict constant time, preventing side-channel byte extraction.

### 3. Session & Transport Cookie Hardening
- **HttpOnly**: Instructs the browser that session cookies must never be read by client-side scripts. Prevents session theft via Cross-Site Scripting (XSS).
- **SameSite=Lax**: Restricts the cookie from being sent on third-party cross-site requests, mitigating Cross-Site Request Forgery (CSRF).
- **Session Purging**: A built-in database-level cleaner sweeps expired session records upon every successful login and logout sequence.

---

## 📝 Running Tests

To verify backend routing logic, session recovery, cascading deletions, and timing attack protection, execute the built-in automated test suite:

```powershell
python test_app.py
```

> [!NOTE]
> The automated test suite spins up a background server on port `8004`, performs integration tests, and forcefully cleans up temporary databases automatically. Because timing protection checks execute intensive hash cycles, these tests may take up to 2–4 seconds to complete.

---

## 📄 License & Credits
Nexus is released under the **MIT License**. Created and engineered for maximum security, zero-dependency lightweight deployments, and beautiful, standard-compliant Agile workflows.
