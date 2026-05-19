import http.server
import socketserver
import sqlite3
import json
import os
import urllib.parse
from datetime import datetime

PORT = 8003
DB_FILE = "database.db"

# Ensure we're in the right directory
os.chdir(os.path.dirname(os.path.abspath(__file__)))

def init_db():
    conn = sqlite3.connect(DB_FILE)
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
    
    conn.commit()
    conn.close()

init_db()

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

    def get_db(self):
        conn = sqlite3.connect(DB_FILE)
        conn.row_factory = dict_factory
        return conn

    def do_GET(self):
        path = urllib.parse.urlparse(self.path).path
        
        if not path.startswith('/api/'):
            return super().do_GET()

        conn = self.get_db()
        cursor = conn.cursor()

        if path == '/api/projects':
            cursor.execute("SELECT * FROM projects ORDER BY created_at DESC")
            projects = cursor.fetchall()
            self.send_json(projects)
            
        elif path == '/api/templates':
            cursor.execute("SELECT * FROM project_templates")
            self.send_json(cursor.fetchall())
            
        elif path.startswith('/api/projects/'):
            # e.g. /api/projects/1/tasks
            parts = path.split('/')
            if len(parts) == 5 and parts[4] == 'tasks':
                project_id = parts[3]
                cursor.execute("SELECT * FROM tasks WHERE project_id = ?", (project_id,))
                self.send_json(cursor.fetchall())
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

        content_length = int(self.headers.get('Content-Length', 0))
        post_data = self.rfile.read(content_length)
        data = json.loads(post_data.decode('utf-8'))

        conn = self.get_db()
        cursor = conn.cursor()

        if path == '/api/projects':
            cursor.execute("INSERT INTO projects (name, description, status, template_id, custom_fields) VALUES (?, ?, ?, ?, ?)", 
                           (data.get('name'), data.get('description', ''), data.get('status', 'Planning'), data.get('template_id'), data.get('custom_fields', '{}')))
            conn.commit()
            self.send_json({"id": cursor.lastrowid, "message": "Project created"})
            
        elif path == '/api/templates':
            cursor.execute("INSERT INTO project_templates (name, fields) VALUES (?, ?)", 
                           (data.get('name'), data.get('fields', '[]')))
            conn.commit()
            self.send_json({"id": cursor.lastrowid, "message": "Template created"})
            
        elif path == '/api/tasks':
            cursor.execute("INSERT INTO tasks (project_id, title, description, status) VALUES (?, ?, ?, ?)", 
                           (data.get('project_id'), data.get('title'), data.get('description', ''), data.get('status', 'To Do')))
            conn.commit()
            self.send_json({"id": cursor.lastrowid, "message": "Task created"})

        elif path == '/api/wikis':
            cursor.execute("INSERT INTO wiki_pages (project_id, title, content) VALUES (?, ?, ?)", 
                           (data.get('project_id'), data.get('title'), data.get('content', '')))
            conn.commit()
            self.send_json({"id": cursor.lastrowid, "message": "Wiki created"})

        else:
            self.send_json({"error": "Endpoint not found"}, 404)

        conn.close()

    def do_PUT(self):
        path = urllib.parse.urlparse(self.path).path
        content_length = int(self.headers.get('Content-Length', 0))
        post_data = self.rfile.read(content_length)
        data = json.loads(post_data.decode('utf-8'))

        conn = self.get_db()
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
            conn.commit()
            self.send_json({"message": "Task updated"})
            
        elif path.startswith('/api/wikis/'):
            wiki_id = path.split('/')[-1]
            if 'title' in data:
                cursor.execute("UPDATE wiki_pages SET title = ? WHERE id = ?", (data['title'], wiki_id))
            if 'content' in data:
                cursor.execute("UPDATE wiki_pages SET content = ? WHERE id = ?", (data['content'], wiki_id))
            conn.commit()
            self.send_json({"message": "Wiki updated"})
            
        else:
            self.send_json({"error": "Endpoint not found"}, 404)

        conn.close()


if __name__ == "__main__":
    with socketserver.TCPServer(("", PORT), APIHandler) as httpd:
        print(f"Serving at http://localhost:{PORT}")
        httpd.serve_forever()
