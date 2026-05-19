import http.server
import socketserver
import sqlite3
import json
import os
import urllib.parse
import secrets
import hashlib
import hmac
from datetime import datetime, timedelta, timezone
from http.cookies import SimpleCookie

PORT = 8003
DB_FILE = os.environ.get("NEXUS_DB_PATH", "database.db")

# Ensure we're in the right directory
os.chdir(os.path.dirname(os.path.abspath(__file__)))

def init_db():
    conn = sqlite3.connect(DB_FILE)
    conn.execute("PRAGMA foreign_keys = ON;")
    cursor = conn.cursor()
    
    # Create tables
    cursor.execute('''
    CREATE TABLE IF NOT EXISTS projects (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        description TEXT,
        status TEXT DEFAULT 'Planning',
        template_id INTEGER,
        custom_fields TEXT DEFAULT '{}',
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
    ''')

    cursor.execute('''
    CREATE TABLE IF NOT EXISTS project_templates (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        fields TEXT NOT NULL
    )
    ''')

    # Seed default template if none exist
    cursor.execute("SELECT COUNT(*) as count FROM project_templates")
    if cursor.fetchone()[0] == 0:
        default_fields = '[{"name": "Client", "type": "text"}, {"name": "Budget", "type": "number"}, {"name": "Due Date", "type": "date"}]'
        cursor.execute("INSERT INTO project_templates (name, fields) VALUES (?, ?)", ("Default Template", default_fields))

    try:
        cursor.execute("ALTER TABLE projects ADD COLUMN status TEXT DEFAULT 'Planning'")
    except sqlite3.OperationalError:
        pass # Column already exists
    
    try:
        cursor.execute("ALTER TABLE projects ADD COLUMN template_id INTEGER")
        cursor.execute("ALTER TABLE projects ADD COLUMN custom_fields TEXT DEFAULT '{}'")
    except sqlite3.OperationalError:
        pass # Columns already exist
    
    cursor.execute('''
    CREATE TABLE IF NOT EXISTS tasks (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        project_id INTEGER NOT NULL,
        title TEXT NOT NULL,
        description TEXT,
        status TEXT DEFAULT 'To Do',
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY(project_id) REFERENCES projects(id)
    )
    ''')
    
    cursor.execute('''
    CREATE TABLE IF NOT EXISTS wiki_pages (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        project_id INTEGER NOT NULL,
        title TEXT NOT NULL,
        content TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY(project_id) REFERENCES projects(id)
    )
    ''')

    cursor.execute('''
    CREATE TABLE IF NOT EXISTS tags (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        color TEXT NOT NULL
    )
    ''')

    cursor.execute('''
    CREATE TABLE IF NOT EXISTS task_tags (
        task_id INTEGER,
        tag_id INTEGER,
        FOREIGN KEY(task_id) REFERENCES tasks(id),
        FOREIGN KEY(tag_id) REFERENCES tags(id),
        PRIMARY KEY(task_id, tag_id)
    )
    ''')

    cursor.execute('''
    CREATE TABLE IF NOT EXISTS task_comments (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        task_id INTEGER NOT NULL,
        content TEXT NOT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY(task_id) REFERENCES tasks(id) ON DELETE CASCADE
    )
    ''')

    # SQLite migrations for tasks table
    try:
        cursor.execute("ALTER TABLE tasks ADD COLUMN priority TEXT DEFAULT 'Medium'")
    except sqlite3.OperationalError:
        pass

    try:
        cursor.execute("ALTER TABLE tasks ADD COLUMN due_date TEXT DEFAULT NULL")
    except sqlite3.OperationalError:
        pass

    try:
        cursor.execute("ALTER TABLE tasks ADD COLUMN subtasks TEXT DEFAULT '[]'")
    except sqlite3.OperationalError:
        pass

    # SQLite migrations for wiki_pages table
    try:
        cursor.execute("ALTER TABLE wiki_pages ADD COLUMN parent_id INTEGER DEFAULT NULL")
    except sqlite3.OperationalError:
        pass

    # New Users Table
    cursor.execute('''
    CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        username TEXT NOT NULL UNIQUE,
        password_hash TEXT NOT NULL,
        email TEXT NOT NULL UNIQUE,
        avatar_url TEXT DEFAULT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
    ''')

    # New Sessions Table
    cursor.execute('''
    CREATE TABLE IF NOT EXISTS sessions (
        id TEXT PRIMARY KEY,
        user_id INTEGER NOT NULL,
        expires_at DATETIME NOT NULL,
        FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
    )
    ''')

    # Alter Tasks Table for Assignment (relational)
    try:
        cursor.execute("ALTER TABLE tasks ADD COLUMN assigned_to INTEGER REFERENCES users(id)")
    except sqlite3.OperationalError:
        pass # Column already exists

    # Seed default templates & tags
    cursor.execute("SELECT COUNT(*) as count FROM tags")
    if cursor.fetchone()[0] == 0:
        default_tags = [
            ("Feature", "#6366f1"),
            ("Bug", "#ef4444"),
            ("Docs", "#22c55e"),
            ("Design", "#a855f7"),
            ("High Priority", "#f97316"),
            ("Blocked", "#ec4899")
        ]
        cursor.executemany("INSERT INTO tags (name, color) VALUES (?, ?)", default_tags)
    
    conn.commit()
    conn.close()

init_db()

DUMMY_SIGNATURE = "pbkdf2_sha256$600000$00000000000000000000000000000000$0000000000000000000000000000000000000000000000000000000000000000"

def hash_password(password: str) -> str:
    """Derive hash and compile signature string format using 600,000 iterations and 16-byte salt."""
    salt = os.urandom(16)
    iterations = 600000
    derived_key = hashlib.pbkdf2_hmac(
        'sha256',
        password.encode('utf-8'),
        salt,
        iterations
    )
    return f"pbkdf2_sha256${iterations}${salt.hex()}${derived_key.hex()}"

def verify_password(password: str, stored_signature: str) -> bool:
    """Parse structure details and compare computed hashes in constant time.
    Includes DUMMY_SIGNATURE validation for missing usernames to neutralize timing-attack username enumerations.
    """
    is_dummy = False
    if not stored_signature:
        stored_signature = DUMMY_SIGNATURE
        is_dummy = True
    
    try:
        parts = stored_signature.split('$')
        if len(parts) != 4 or parts[0] != 'pbkdf2_sha256':
            parts = DUMMY_SIGNATURE.split('$')
            is_dummy = True

        iterations = int(parts[1])
        salt = bytes.fromhex(parts[2])
        stored_hash = bytes.fromhex(parts[3])

        computed_hash = hashlib.pbkdf2_hmac(
            'sha256',
            password.encode('utf-8'),
            salt,
            iterations
        )
        
        matches = hmac.compare_digest(computed_hash, stored_hash)
        if is_dummy:
            return False
        return matches
    except Exception:
        return False

SESSION_EXPIRY_DAYS = 7

def generate_session(conn, user_id):
    """Generates a secure cryptographically random token, saves it with a 7-day expiration."""
    token = secrets.token_hex(32)
    expires_at = (datetime.now(timezone.utc).replace(tzinfo=None) + timedelta(days=SESSION_EXPIRY_DAYS)).strftime('%Y-%m-%d %H:%M:%S')
    
    cursor = conn.cursor()
    cursor.execute("INSERT INTO sessions (id, user_id, expires_at) VALUES (?, ?, ?)", (token, user_id, expires_at))
    conn.commit()
    return token

def get_current_user_from_headers(headers, conn):
    """Checks cookie headers to fetch the authorized user."""
    cookie_header = headers.get('Cookie', '')
    if not cookie_header:
        return None
        
    cookie = SimpleCookie()
    try:
        cookie.load(cookie_header)
    except Exception:
        return None
        
    if 'session_id' not in cookie:
        return None
        
    session_token = cookie['session_id'].value
    cursor = conn.cursor()
    cursor.execute('''
        SELECT u.* FROM users u 
        JOIN sessions s ON u.id = s.user_id 
        WHERE s.id = ? AND s.expires_at > datetime('now')
    ''', (session_token,))
    return cursor.fetchone()

def clean_expired_sessions(conn):
    """Purges stale session records."""
    cursor = conn.cursor()
    cursor.execute("DELETE FROM sessions WHERE expires_at <= datetime('now')")
    conn.commit()

def dict_factory(cursor, row):
    d = {}
    for idx, col in enumerate(cursor.description):
        d[col[0]] = row[idx]
    return d

class APIHandler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        # Serve static files from the client directory
        client_dir = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'client')
        super().__init__(*args, directory=client_dir, **kwargs)

    def do_OPTIONS(self):
        self.send_response(200, "ok")
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS')
        self.send_header("Access-Control-Allow-Headers", "X-Requested-With, Content-type")
        self.end_headers()

    def end_headers(self):
        self.send_header('Access-Control-Allow-Origin', '*')
        super().end_headers()

    def send_json(self, data, status=200):
        self.send_response(status)
        self.send_header('Content-type', 'application/json')
        self.end_headers()
        self.wfile.write(json.dumps(data).encode('utf-8'))

    def send_json_with_cookie(self, data, cookie_name, cookie_value, max_age=604800, status=200):
        self.send_response(status)
        self.send_header('Content-type', 'application/json')
        self.send_header('Set-Cookie', f'{cookie_name}={cookie_value}; Path=/; HttpOnly; SameSite=Lax; Max-Age={max_age}')
        self.end_headers()
        self.wfile.write(json.dumps(data).encode('utf-8'))

    def clear_cookie(self, cookie_name, data=None, status=200):
        if data is None:
            data = {"message": "Logout successful"}
        self.send_response(status)
        self.send_header('Content-type', 'application/json')
        self.send_header('Set-Cookie', f'{cookie_name}=; Path=/; HttpOnly; SameSite=Lax; Expires=Thu, 01 Jan 1970 00:00:00 GMT')
        self.end_headers()
        self.wfile.write(json.dumps(data).encode('utf-8'))

    def check_global_auth(self, conn):
        path = urllib.parse.urlparse(self.path).path
        if path.startswith('/api/'):
            if path in ('/api/auth/login', '/api/auth/register'):
                return True
            
            user = get_current_user_from_headers(self.headers, conn)
            if user:
                self.current_user = user
                return True
            
            self.send_json({"error": "Unauthorized session"}, 401)
            return False
        return True

    def get_db(self):
        conn = sqlite3.connect(DB_FILE)
        conn.execute("PRAGMA foreign_keys = ON;")
        conn.row_factory = dict_factory
        return conn

    def do_GET(self):
        path = urllib.parse.urlparse(self.path).path
        
        if not path.startswith('/api/'):
            return super().do_GET()

        conn = self.get_db()
        if not self.check_global_auth(conn):
            conn.close()
            return

        cursor = conn.cursor()
        parts = path.split('/')

        if path == '/api/projects':
            cursor.execute("SELECT * FROM projects ORDER BY created_at DESC")
            projects = cursor.fetchall()
            self.send_json(projects)
            
        elif path == '/api/templates':
            cursor.execute("SELECT * FROM project_templates")
            self.send_json(cursor.fetchall())
            
        elif path == '/api/tags':
            cursor.execute("SELECT * FROM tags")
            self.send_json(cursor.fetchall())

        elif path == '/api/auth/me':
            user_data = {
                "id": self.current_user['id'],
                "username": self.current_user['username'],
                "email": self.current_user['email'],
                "avatar_url": self.current_user['avatar_url']
            }
            self.send_json(user_data)

        elif path == '/api/users':
            cursor.execute("SELECT id, username, avatar_url FROM users ORDER BY username ASC")
            self.send_json(cursor.fetchall())
            
        elif len(parts) == 5 and parts[2] == 'tasks' and parts[4] == 'tags':
            task_id = parts[3]
            cursor.execute("SELECT t.* FROM tags t JOIN task_tags tt ON t.id = tt.tag_id WHERE tt.task_id = ?", (task_id,))
            self.send_json(cursor.fetchall())
            
        elif len(parts) == 5 and parts[2] == 'tasks' and parts[4] == 'comments':
            task_id = parts[3]
            cursor.execute("SELECT * FROM task_comments WHERE task_id = ? ORDER BY created_at ASC", (task_id,))
            self.send_json(cursor.fetchall())
            
        elif path.startswith('/api/projects/'):
            # e.g. /api/projects/1/tasks
            if len(parts) == 5 and parts[4] == 'tasks':
                project_id = parts[3]
                cursor.execute('''
                    SELECT t.*, 
                           u.username as assignee_username, 
                           u.avatar_url as assignee_avatar_url 
                    FROM tasks t 
                    LEFT JOIN users u ON t.assigned_to = u.id 
                    WHERE t.project_id = ?
                ''', (project_id,))
                tasks = cursor.fetchall()
                for task in tasks:
                    if task.get('assigned_to') is not None:
                        task['assignee'] = {
                            'id': task['assigned_to'],
                            'username': task['assignee_username'],
                            'avatar_url': task['assignee_avatar_url']
                        }
                    else:
                        task['assignee'] = None
                    
                    # Clean up join helper fields
                    task.pop('assignee_username', None)
                    task.pop('assignee_avatar_url', None)

                    cursor.execute("SELECT t.* FROM tags t JOIN task_tags tt ON t.id = tt.tag_id WHERE tt.task_id = ?", (task['id'],))
                    task['tags'] = cursor.fetchall()
                self.send_json(tasks)
            elif len(parts) == 5 and parts[4] == 'wikis':
                project_id = parts[3]
                cursor.execute("SELECT * FROM wiki_pages WHERE project_id = ?", (project_id,))
                self.send_json(cursor.fetchall())
            elif len(parts) == 4:
                project_id = parts[3]
                cursor.execute("SELECT * FROM projects WHERE id = ?", (project_id,))
                project = cursor.fetchone()
                if project:
                    self.send_json(project)
                else:
                    self.send_json({"error": "Not found"}, 404)
        
        elif path == '/api/search':
            query = urllib.parse.urlparse(self.path).query
            params = urllib.parse.parse_qs(query)
            q = params.get('q', [''])[0]
            
            if not q:
                self.send_json({"results": []})
            else:
                like_q = f'%{q}%'
                cursor.execute("SELECT id, name AS title, description, 'project' AS type, id AS project_id FROM projects WHERE name LIKE ? OR description LIKE ?", (like_q, like_q))
                p_res = cursor.fetchall()
                
                cursor.execute("SELECT id, project_id, title, description, 'task' AS type FROM tasks WHERE title LIKE ? OR description LIKE ?", (like_q, like_q))
                t_res = cursor.fetchall()
                
                cursor.execute("SELECT id, project_id, title, content AS description, 'wiki' AS type FROM wiki_pages WHERE title LIKE ? OR content LIKE ?", (like_q, like_q))
                w_res = cursor.fetchall()
                
                self.send_json({"results": p_res + t_res + w_res})

        else:
            self.send_json({"error": "Endpoint not found"}, 404)

        conn.close()

    def do_POST(self):
        path = urllib.parse.urlparse(self.path).path
        
        if not path.startswith('/api/'):
            self.send_response(404)
            self.end_headers()
            return

        conn = self.get_db()
        if not self.check_global_auth(conn):
            conn.close()
            return

        content_length = int(self.headers.get('Content-Length', 0))
        post_data = self.rfile.read(content_length)
        data = json.loads(post_data.decode('utf-8'))

        cursor = conn.cursor()
        parts = path.split('/')

        if path == '/api/auth/register':
            username = data.get('username')
            email = data.get('email')
            password = data.get('password')
            
            if not username or not email or not password:
                self.send_json({"error": "Missing required fields"}, 400)
                conn.close()
                return
                
            cursor.execute("SELECT id FROM users WHERE username = ? COLLATE NOCASE OR email = ? COLLATE NOCASE", (username, email))
            if cursor.fetchone():
                self.send_json({"error": "Username or email is already registered."}, 400)
                conn.close()
                return
                
            avatar_url = f"https://api.dicebear.com/7.x/bottts/svg?seed={username}"
            hashed = hash_password(password)
            try:
                cursor.execute(
                    "INSERT INTO users (username, password_hash, email, avatar_url) VALUES (?, ?, ?, ?)",
                    (username, hashed, email, avatar_url)
                )
                conn.commit()
                self.send_json({"message": "User registered successfully", "user_id": cursor.lastrowid}, 201)
            except Exception as e:
                self.send_json({"error": str(e)}, 500)

        elif path == '/api/auth/login':
            username = data.get('username')
            password = data.get('password')
            
            if not username or not password:
                self.send_json({"error": "Missing credentials"}, 400)
                conn.close()
                return
                
            cursor.execute("SELECT * FROM users WHERE username = ? COLLATE NOCASE OR email = ? COLLATE NOCASE", (username, username))
            user = cursor.fetchone()
            
            stored_hash = user.get('password_hash') if user else None
            is_valid = verify_password(password, stored_hash)
            
            if not user or not is_valid:
                self.send_json({"error": "Invalid username or password"}, 401)
                conn.close()
                return
                
            # Perform sweep
            clean_expired_sessions(conn)
            
            # Generate session
            token = generate_session(conn, user['id'])
            
            user_data = {
                "id": user['id'],
                "username": user['username'],
                "email": user['email'],
                "avatar_url": user['avatar_url']
            }
            self.send_json_with_cookie(
                {"message": "Login successful", "user": user_data},
                "session_id",
                token,
                max_age=604800
            )

        elif path == '/api/auth/logout':
            cookie_header = self.headers.get('Cookie', '')
            if cookie_header:
                cookie = SimpleCookie()
                try:
                    cookie.load(cookie_header)
                    if 'session_id' in cookie:
                        session_token = cookie['session_id'].value
                        cursor.execute("DELETE FROM sessions WHERE id = ?", (session_token,))
                        conn.commit()
                except Exception:
                    pass
            
            # Perform sweep
            clean_expired_sessions(conn)
            
            self.clear_cookie("session_id")

        elif path == '/api/projects':
            cursor.execute("INSERT INTO projects (name, description, status, template_id, custom_fields) VALUES (?, ?, ?, ?, ?)", 
                           (data.get('name'), data.get('description', ''), data.get('status', 'Planning'), data.get('template_id'), data.get('custom_fields', '{}')))
            conn.commit()
            self.send_json({"id": cursor.lastrowid, "message": "Project created"})
            
        elif path == '/api/templates':
            cursor.execute("INSERT INTO project_templates (name, fields) VALUES (?, ?)", 
                           (data.get('name'), data.get('fields', '[]')))
            conn.commit()
            self.send_json({"id": cursor.lastrowid, "message": "Template created"})
            
        elif path == '/api/tags':
            cursor.execute("INSERT INTO tags (name, color) VALUES (?, ?)", 
                           (data.get('name'), data.get('color', '#6366f1')))
            conn.commit()
            self.send_json({"id": cursor.lastrowid, "message": "Tag created"})
            
        elif len(parts) == 5 and parts[2] == 'tasks' and parts[4] == 'tags':
            task_id = parts[3]
            tag_id = data.get('tag_id')
            cursor.execute("INSERT OR IGNORE INTO task_tags (task_id, tag_id) VALUES (?, ?)", (task_id, tag_id))
            conn.commit()
            self.send_json({"message": "Tag assigned"})
            
        elif len(parts) == 5 and parts[2] == 'tasks' and parts[4] == 'comments':
            task_id = parts[3]
            cursor.execute("INSERT INTO task_comments (task_id, content) VALUES (?, ?)", (task_id, data.get('content', '')))
            conn.commit()
            self.send_json({"id": cursor.lastrowid, "message": "Comment posted"})
            
        elif path == '/api/tasks':
            cursor.execute("INSERT INTO tasks (project_id, title, description, status, priority, due_date, subtasks, assigned_to) VALUES (?, ?, ?, ?, ?, ?, ?, ?)", 
                           (data.get('project_id'), data.get('title'), data.get('description', ''), data.get('status', 'To Do'), data.get('priority', 'Medium'), data.get('due_date'), data.get('subtasks', '[]'), data.get('assigned_to')))
            conn.commit()
            self.send_json({"id": cursor.lastrowid, "message": "Task created"})

        elif path == '/api/wikis':
            cursor.execute("INSERT INTO wiki_pages (project_id, title, content, parent_id) VALUES (?, ?, ?, ?)", 
                           (data.get('project_id'), data.get('title'), data.get('content', ''), data.get('parent_id')))
            conn.commit()
            self.send_json({"id": cursor.lastrowid, "message": "Wiki created"})

        else:
            self.send_json({"error": "Endpoint not found"}, 404)

        conn.close()

    def do_PUT(self):
        path = urllib.parse.urlparse(self.path).path
        if not path.startswith('/api/'):
            self.send_response(404)
            self.end_headers()
            return

        conn = self.get_db()
        if not self.check_global_auth(conn):
            conn.close()
            return

        content_length = int(self.headers.get('Content-Length', 0))
        post_data = self.rfile.read(content_length)
        data = json.loads(post_data.decode('utf-8'))

        cursor = conn.cursor()

        if path.startswith('/api/projects/'):
            project_id = path.split('/')[-1]
            if 'status' in data:
                cursor.execute("UPDATE projects SET status = ? WHERE id = ?", (data['status'], project_id))
            if 'custom_fields' in data:
                cursor.execute("UPDATE projects SET custom_fields = ? WHERE id = ?", (data['custom_fields'], project_id))
            if 'name' in data:
                cursor.execute("UPDATE projects SET name = ? WHERE id = ?", (data['name'], project_id))
            if 'description' in data:
                cursor.execute("UPDATE projects SET description = ? WHERE id = ?", (data['description'], project_id))
            conn.commit()
            self.send_json({"message": "Project updated"})

        elif path.startswith('/api/tasks/'):
            task_id = path.split('/')[-1]
            if 'status' in data:
                cursor.execute("UPDATE tasks SET status = ? WHERE id = ?", (data['status'], task_id))
            if 'title' in data:
                cursor.execute("UPDATE tasks SET title = ? WHERE id = ?", (data['title'], task_id))
            if 'description' in data:
                cursor.execute("UPDATE tasks SET description = ? WHERE id = ?", (data['description'], task_id))
            if 'priority' in data:
                cursor.execute("UPDATE tasks SET priority = ? WHERE id = ?", (data['priority'], task_id))
            if 'due_date' in data:
                cursor.execute("UPDATE tasks SET due_date = ? WHERE id = ?", (data['due_date'], task_id))
            if 'subtasks' in data:
                cursor.execute("UPDATE tasks SET subtasks = ? WHERE id = ?", (data['subtasks'], task_id))
            if 'assigned_to' in data:
                cursor.execute("UPDATE tasks SET assigned_to = ? WHERE id = ?", (data['assigned_to'], task_id))
            conn.commit()
            self.send_json({"message": "Task updated"})
            
        elif path.startswith('/api/wikis/'):
            wiki_id = path.split('/')[-1]
            if 'title' in data:
                cursor.execute("UPDATE wiki_pages SET title = ? WHERE id = ?", (data['title'], wiki_id))
            if 'content' in data:
                cursor.execute("UPDATE wiki_pages SET content = ? WHERE id = ?", (data['content'], wiki_id))
            if 'parent_id' in data:
                cursor.execute("UPDATE wiki_pages SET parent_id = ? WHERE id = ?", (data['parent_id'], wiki_id))
            conn.commit()
            self.send_json({"message": "Wiki updated"})
            
        else:
            self.send_json({"error": "Endpoint not found"}, 404)

        conn.close()

    def do_DELETE(self):
        path = urllib.parse.urlparse(self.path).path
        if not path.startswith('/api/'):
            self.send_response(404)
            self.end_headers()
            return
            
        conn = self.get_db()
        if not self.check_global_auth(conn):
            conn.close()
            return

        parts = path.split('/')
        cursor = conn.cursor()
        
        # e.g., /api/tasks/<task_id>/tags/<tag_id>
        if len(parts) == 6 and parts[2] == 'tasks' and parts[4] == 'tags':
            task_id = parts[3]
            tag_id = parts[5]
            cursor.execute("DELETE FROM task_tags WHERE task_id = ? AND tag_id = ?", (task_id, tag_id))
            conn.commit()
            self.send_json({"message": "Tag unassigned"})
        # e.g., /api/tasks/<task_id>
        elif len(parts) == 4 and parts[2] == 'tasks':
            task_id = parts[3]
            cursor.execute("DELETE FROM tasks WHERE id = ?", (task_id,))
            cursor.execute("DELETE FROM task_tags WHERE task_id = ?", (task_id,))
            cursor.execute("DELETE FROM task_comments WHERE task_id = ?", (task_id,))
            conn.commit()
            self.send_json({"message": "Task deleted"})
        # e.g., /api/wikis/<wiki_id>
        elif len(parts) == 4 and parts[2] == 'wikis':
            wiki_id = parts[3]
            cursor.execute("DELETE FROM wiki_pages WHERE id = ? OR parent_id = ?", (wiki_id, wiki_id))
            conn.commit()
            self.send_json({"message": "Wiki page deleted"})
        # e.g., /api/projects/<project_id>
        elif len(parts) == 4 and parts[2] == 'projects':
            project_id = parts[3]
            cursor.execute("DELETE FROM tasks WHERE project_id = ?", (project_id,))
            cursor.execute("DELETE FROM wiki_pages WHERE project_id = ?", (project_id,))
            cursor.execute("DELETE FROM projects WHERE id = ?", (project_id,))
            conn.commit()
            self.send_json({"message": "Project deleted"})
        else:
            self.send_json({"error": "Endpoint not found"}, 404)
            
        conn.close()


if __name__ == "__main__":
    with socketserver.TCPServer(("", PORT), APIHandler) as httpd:
        print(f"Serving at http://localhost:{PORT}")
        httpd.serve_forever()
