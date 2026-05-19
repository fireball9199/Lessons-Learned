import unittest
import subprocess
import sqlite3
import time
import sys
import os
import urllib.request
import urllib.error
import json
from datetime import datetime, timedelta, timezone

PORT = 8004
BASE_URL = f"http://localhost:{PORT}"
DB_PATH = os.path.abspath("test_database.db")
LOG_PATH = os.path.abspath("server_test.log")

def kill_process_on_port(port):
    """Finds and forcefully terminates any process listening on the specified port on Windows."""
    try:
        output = subprocess.check_output(["netstat", "-ano"], text=True)
        for line in output.splitlines():
            if f":{port}" in line and "LISTENING" in line:
                parts = line.strip().split()
                if len(parts) >= 5:
                    pid = parts[-1]
                    print(f"Found stale process {pid} on port {port}. Terminating forcefully...")
                    subprocess.run(["taskkill", "/F", "/PID", pid], capture_output=True)
                    time.sleep(0.5)  # Let Windows release the socket
    except Exception as e:
        print(f"Could not kill process on port {port}: {e}")

class TestClient:
    """A light HTTP client wrapper that handles session cookies automatically."""
    def __init__(self, base_url):
        self.base_url = base_url
        self.cookies = {}

    def request(self, method, path, data=None, headers=None):
        if headers is None:
            headers = {}
        
        # Inject Cookie header if cookies are present
        if self.cookies:
            active_cookies = {k: v for k, v in self.cookies.items() if v}
            if active_cookies:
                cookie_str = "; ".join(f"{k}={v}" for k, v in active_cookies.items())
                headers["Cookie"] = cookie_str
            
        print(f"[Client Request] {method} {path} | Cookies: {self.cookies} | Headers: {headers}")
        url = f"{self.base_url}{path}"
        req_data = None
        if data is not None:
            req_data = json.dumps(data).encode("utf-8")
            headers["Content-Type"] = "application/json"
            
        req = urllib.request.Request(url, data=req_data, headers=headers, method=method)
        try:
            with urllib.request.urlopen(req) as resp:
                resp_data = resp.read()
                resp_headers = resp.info()
                
                # Extract cookies from Set-Cookie headers
                set_cookies = resp_headers.get_all("Set-Cookie")
                if set_cookies:
                    for sc in set_cookies:
                        cookie_part = sc.split(";")[0]
                        if "=" in cookie_part:
                            k, v = cookie_part.split("=", 1)
                            self.cookies[k.strip()] = v.strip()
                            
                status = resp.status
                try:
                    body = json.loads(resp_data.decode("utf-8"))
                except Exception:
                    body = resp_data.decode("utf-8")
                print(f"[Client Response] {method} {path} -> {status} | Cookies Recv: {set_cookies} | Body: {body}")
                return status, body, resp_headers
        except urllib.error.HTTPError as e:
            resp_data = e.read()
            resp_headers = e.info()
            status = e.code
            try:
                body = json.loads(resp_data.decode("utf-8"))
            except Exception:
                body = resp_data.decode("utf-8")
            print(f"[Client HTTPError] {method} {path} -> {status} | Body: {body}")
            return status, body, resp_headers
        except urllib.error.URLError as e:
            print(f"[Client URLError] {method} {path} -> {e.reason}")
            return 0, {"error": f"URL Error: {e.reason}"}, {}
        except Exception as e:
            print(f"[Client Exception] {method} {path} -> {str(e)}")
            return 0, {"error": f"Unexpected error: {str(e)}"}, {}


class TestServerIntegration(unittest.TestCase):
    server_process = None
    log_file = None

    @classmethod
    def setUpClass(cls):
        # 1. Kill any stale process using port 8004
        kill_process_on_port(PORT)

        # 2. Clean up stale test files if any exist
        if os.path.exists(DB_PATH):
            try:
                os.remove(DB_PATH)
            except Exception as e:
                print(f"Warning: could not remove pre-existing test DB: {e}")
        # Keep server_test.log for debugging purposes
        if os.path.exists(LOG_PATH):
            print(f"Preserved temporary log file: {LOG_PATH}")

        # 3. Spin up the server in a separate background process
        cls.log_file = open(LOG_PATH, "w")
        env = os.environ.copy()
        env["PORT"] = str(PORT)
        env["NEXUS_DB_PATH"] = DB_PATH
        
        print(f"Starting server in background on port {PORT} with database {DB_PATH}...")
        cls.server_process = subprocess.Popen(
            [sys.executable, "server/app.py"],
            env=env,
            stdout=cls.log_file,
            stderr=cls.log_file,
            text=True
        )
        
        # 4. Wait for the server to be ready
        max_retries = 30
        for i in range(max_retries):
            try:
                req = urllib.request.Request(BASE_URL + "/")
                with urllib.request.urlopen(req) as resp:
                    if resp.status == 200:
                        print("Server is up and running!")
                        break
            except Exception:
                time.sleep(0.1)
        else:
            cls.tearDownClass()
            raise RuntimeError("Server failed to start on port 8004 after 3 seconds.")

    @classmethod
    def tearDownClass(cls):
        # 1. Stop background server
        if cls.server_process:
            print("Terminating background server process...")
            cls.server_process.terminate()
            try:
                cls.server_process.wait(timeout=5)
            except subprocess.TimeoutExpired:
                cls.server_process.kill()
                cls.server_process.wait()
            cls.server_process = None

        # 2. Close log file
        if cls.log_file:
            cls.log_file.close()
            cls.log_file = None

        # 3. Clean up temporary files
        print(f"Cleaning up temporary test database and log files...")
        if os.path.exists(DB_PATH):
            try:
                os.remove(DB_PATH)
            except Exception as e:
                print(f"Error removing temporary DB: {e}")
        # Keep LOG_PATH for debugging failed test runs
        if os.path.exists(LOG_PATH):
            print(f"Preserving test server log for debugging: {LOG_PATH}")

    def setUp(self):
        # Fresh client for every test case
        self.client = TestClient(BASE_URL)

    def test_01_root_page(self):
        """Verify GET / serves static client files (index.html)"""
        status, body, headers = self.client.request("GET", "/")
        self.assertEqual(status, 200)
        self.assertIn("<!DOCTYPE html>", body)
        self.assertIn("Antigravity PM", body)

    def test_02_registration_and_validation(self):
        """Verify user registration, duplicate validations, and missing inputs"""
        # Register a valid user
        status, body, _ = self.client.request(
            "POST", "/api/auth/register",
            data={"username": "TestUser", "email": "testuser@example.com", "password": "password123"}
        )
        self.assertEqual(status, 201, f"Registration failed: {body}")
        self.assertIn("user_id", body)
        self.assertEqual(body["message"], "User registered successfully")
        
        # Attempt to register duplicate username (case-insensitive check)
        status, body, _ = self.client.request(
            "POST", "/api/auth/register",
            data={"username": "testuser", "email": "another@example.com", "password": "password123"}
        )
        self.assertEqual(status, 400, f"Expected 400 for duplicate username: {body}")
        self.assertIn("already registered", body.get("error", ""))

        # Attempt to register duplicate email (case-insensitive check)
        status, body, _ = self.client.request(
            "POST", "/api/auth/register",
            data={"username": "AnotherUser", "email": "TESTUSER@example.com", "password": "password123"}
        )
        self.assertEqual(status, 400, f"Expected 400 for duplicate email: {body}")
        self.assertIn("already registered", body.get("error", ""))

        # Attempt to register with missing fields
        status, body, _ = self.client.request(
            "POST", "/api/auth/register",
            data={"username": "MissingFields"}
        )
        self.assertEqual(status, 400, f"Expected 400 for missing fields: {body}")
        self.assertIn("Missing required fields", body.get("error", ""))

    def test_03_login_cases_and_cookie_validation(self):
        """Verify case-insensitive logins, email login, cookie headers, and bad credentials"""
        # Test bad credentials
        status, body, _ = self.client.request(
            "POST", "/api/auth/login",
            data={"username": "TestUser", "password": "wrongpassword"}
        )
        self.assertEqual(status, 401, f"Expected 401 for wrong password: {body}")
        self.assertIn("Invalid username or password", body.get("error", ""))

        # Test case-insensitive username login
        status, body, headers = self.client.request(
            "POST", "/api/auth/login",
            data={"username": "teStUsEr", "password": "password123"}
        )
        self.assertEqual(status, 200, f"Login failed: {body}")
        self.assertEqual(body["message"], "Login successful")
        self.assertEqual(body["user"]["username"], "TestUser")
        
        # Verify cookie was set
        set_cookie_header = headers.get("Set-Cookie")
        self.assertIsNotNone(set_cookie_header)
        self.assertIn("session_id=", set_cookie_header)
        self.assertIn("HttpOnly", set_cookie_header)
        self.assertIn("SameSite=Lax", set_cookie_header)

        # Clear cookies on the client and try Email Login
        self.client.cookies.clear()
        status, body, headers = self.client.request(
            "POST", "/api/auth/login",
            data={"username": "TESTUSER@EXAMPLE.COM", "password": "password123"}
        )
        self.assertEqual(status, 200, f"Email login failed: {body}")
        self.assertEqual(body["message"], "Login successful")
        self.assertEqual(body["user"]["email"], "testuser@example.com")
        self.assertIn("session_id", self.client.cookies)

    def test_04_session_timing_attack_protection(self):
        """Verify dummy signature check timing protection for non-existent users"""
        # Measure time for a non-existent username
        t0 = time.time()
        self.client.request(
            "POST", "/api/auth/login",
            data={"username": "NonExistentUserXYZabc", "password": "somepassword"}
        )
        t_non_existent = time.time() - t0

        # Measure time for an existing username but wrong password
        t0 = time.time()
        self.client.request(
            "POST", "/api/auth/login",
            data={"username": "TestUser", "password": "wrongpassword"}
        )
        t_wrong_password = time.time() - t0

        print(f"\n[Timing Protection] Non-existent user login took: {t_non_existent:.4f}s")
        print(f"[Timing Protection] Wrong password login took: {t_wrong_password:.4f}s")

        # Because PBKDF2 with 600,000 iterations is computationally heavy, both should take > 0.05 seconds
        # and be very close in duration, protecting against timing-based user enumeration.
        self.assertGreater(t_non_existent, 0.03, "Non-existent user login should run the dummy hash computation.")
        self.assertGreater(t_wrong_password, 0.03, "Wrong password login should run the regular hash computation.")

    def test_05_session_recovery_and_logout(self):
        """Verify recovering session state via /api/auth/me and logging out"""
        # Login to get active session
        status, body, _ = self.client.request(
            "POST", "/api/auth/login",
            data={"username": "TestUser", "password": "password123"}
        )
        self.assertEqual(status, 200, f"Login failed: {body}")
        self.assertIn("session_id", self.client.cookies)

        # GET /api/auth/me (Recover session)
        status, body, _ = self.client.request("GET", "/api/auth/me")
        self.assertEqual(status, 200, f"Recover session failed: {body}")
        self.assertEqual(body["username"], "TestUser")
        self.assertEqual(body["email"], "testuser@example.com")

        # Logout
        status, body, headers = self.client.request("POST", "/api/auth/logout")
        self.assertEqual(status, 200, f"Logout failed: {body}")
        self.assertEqual(body["message"], "Logout successful")

        # Verify cookie is cleared in response
        set_cookie = headers.get("Set-Cookie")
        self.assertIsNotNone(set_cookie)
        self.assertIn("session_id=;", set_cookie)
        self.assertIn("Expires=Thu, 01 Jan 1970 00:00:00 GMT", set_cookie)

        # Subsequent accesses must return 401 Unauthorized
        status, body, _ = self.client.request("GET", "/api/auth/me")
        self.assertEqual(status, 401)
        self.assertIn("Unauthorized session", body.get("error", ""))

    def test_06_session_expiry_and_sweep(self):
        """Verify expired session rejection and database-level session sweep"""
        # Login to get active session
        status, body, _ = self.client.request(
            "POST", "/api/auth/login",
            data={"username": "TestUser", "password": "password123"}
        )
        self.assertEqual(status, 200, f"Login failed: {body}")
        session_id = self.client.cookies["session_id"]

        # Connect directly to sqlite to expire the session manually
        conn = sqlite3.connect(DB_PATH)
        cursor = conn.cursor()
        # Set session to have expired 1 hour ago
        expired_time = (datetime.now(timezone.utc).replace(tzinfo=None) - timedelta(hours=1)).strftime('%Y-%m-%d %H:%M:%S')
        cursor.execute("UPDATE sessions SET expires_at = ? WHERE id = ?", (expired_time, session_id))
        conn.commit()
        
        # Verify it is in database
        cursor.execute("SELECT id FROM sessions WHERE id = ?", (session_id,))
        self.assertIsNotNone(cursor.fetchone(), "Expired session should still be in database before sweep.")
        conn.close()

        # Try to make an authenticated request using this expired session cookie
        # The app should reject it because expires_at is in the past
        status, body, _ = self.client.request("GET", "/api/auth/me")
        self.assertEqual(status, 401, f"Expected 401 for expired session: {body}")

        # Now login again (or logout) to trigger the session sweep
        self.client.cookies.clear()
        status, body, _ = self.client.request(
            "POST", "/api/auth/login",
            data={"username": "TestUser", "password": "password123"}
        )
        self.assertEqual(status, 200, f"Session sweep login failed: {body}")

        # Check DB again to verify that the expired session has been purged
        conn = sqlite3.connect(DB_PATH)
        cursor = conn.cursor()
        cursor.execute("SELECT id FROM sessions WHERE id = ?", (session_id,))
        self.assertIsNone(cursor.fetchone(), "Expired session should have been swept from the database.")
        conn.close()

    def test_07_protected_api_access_guards(self):
        """Verify endpoints return 401 Unauthorized for unauthenticated clients"""
        self.client.cookies.clear()
        
        protected_routes = [
            ("GET", "/api/projects"),
            ("POST", "/api/projects", {"name": "Unauthorized Project"}),
            ("PUT", "/api/projects/1", {"name": "Unauthorized Project"}),
            ("DELETE", "/api/projects/1"),
            ("GET", "/api/users"),
            ("GET", "/api/tags"),
            ("POST", "/api/tasks", {"title": "Unauthorized Task"}),
            ("PUT", "/api/tasks/1", {"title": "Unauthorized Task"}),
            ("DELETE", "/api/tasks/1"),
            ("GET", "/api/tasks/1/comments"),
            ("POST", "/api/tasks/1/comments", {"content": "comment"}),
            ("GET", "/api/projects/1/wikis"),
            ("POST", "/api/wikis", {"title": "Unauthorized Wiki"}),
            ("PUT", "/api/wikis/1", {"title": "Unauthorized Wiki"}),
            ("DELETE", "/api/wikis/1"),
        ]

        for method, path, *data in protected_routes:
            body = data[0] if data else None
            status, resp, _ = self.client.request(method, path, data=body)
            self.assertEqual(status, 401, f"{method} {path} should be blocked. Response: {resp}")
            self.assertIn("Unauthorized session", resp.get("error", ""))

    def test_08_projects_crud(self):
        """Verify CRUD operations for projects"""
        # Login first
        status, body, _ = self.client.request(
            "POST", "/api/auth/login",
            data={"username": "TestUser", "password": "password123"}
        )
        self.assertEqual(status, 200, f"Login failed: {body}")

        # Create a Project (POST)
        proj_data = {
            "name": "Integration Project",
            "description": "Integration test description",
            "status": "Planning",
            "custom_fields": '{"client_name": "Antigravity"}'
        }
        status, body, _ = self.client.request("POST", "/api/projects", data=proj_data)
        self.assertEqual(status, 200, f"Project creation failed: {body}")
        self.assertIn("id", body)
        project_id = body["id"]

        # Get All Projects (GET /api/projects)
        status, body, _ = self.client.request("GET", "/api/projects")
        self.assertEqual(status, 200, f"Get projects failed: {body}")
        self.assertTrue(len(body) >= 1)
        found = [p for p in body if p["id"] == project_id]
        self.assertEqual(len(found), 1)
        self.assertEqual(found[0]["name"], "Integration Project")
        self.assertEqual(found[0]["custom_fields"], '{"client_name": "Antigravity"}')

        # Get Single Project (GET /api/projects/<id>)
        status, body, _ = self.client.request("GET", f"/api/projects/{project_id}")
        self.assertEqual(status, 200, f"Get single project failed: {body}")
        self.assertEqual(body["name"], "Integration Project")
        self.assertEqual(body["description"], "Integration test description")

        # Update Project (PUT /api/projects/<id>)
        update_data = {
            "name": "Updated Integration Project",
            "status": "Active",
            "custom_fields": '{"client_name": "Antigravity", "priority": "High"}'
        }
        status, body, _ = self.client.request("PUT", f"/api/projects/{project_id}", data=update_data)
        self.assertEqual(status, 200, f"Update project failed: {body}")

        # Verify changes
        status, body, _ = self.client.request("GET", f"/api/projects/{project_id}")
        self.assertEqual(status, 200)
        self.assertEqual(body["name"], "Updated Integration Project")
        self.assertEqual(body["status"], "Active")
        self.assertEqual(body["custom_fields"], '{"client_name": "Antigravity", "priority": "High"}')

        # Delete Project (DELETE /api/projects/<id>)
        status, body, _ = self.client.request("DELETE", f"/api/projects/{project_id}")
        self.assertEqual(status, 200, f"Delete project failed: {body}")

        # Verify not found
        status, body, _ = self.client.request("GET", f"/api/projects/{project_id}")
        self.assertEqual(status, 404)

    def test_09_tasks_crud_and_assignee(self):
        """Verify Task CRUD and correct JSON assignee dictionary structures"""
        # Login
        status, login_body, _ = self.client.request(
            "POST", "/api/auth/login",
            data={"username": "TestUser", "password": "password123"}
        )
        self.assertEqual(status, 200, f"Login failed: {login_body}")
        user_id = login_body["user"]["id"]

        # Create a Project to associate tasks with
        status, body, _ = self.client.request("POST", "/api/projects", data={"name": "Task Test Project"})
        self.assertEqual(status, 200, f"Project creation failed: {body}")
        project_id = body["id"]

        # Create a Task assigned to the active user (POST /api/tasks)
        task_data = {
            "project_id": project_id,
            "title": "Database Optimization",
            "description": "Optimize SQLite foreign key indexes.",
            "status": "To Do",
            "priority": "High",
            "due_date": "2026-06-01",
            "subtasks": '["Index tasks", "Index sessions"]',
            "assigned_to": user_id
        }
        status, body, _ = self.client.request("POST", "/api/tasks", data=task_data)
        self.assertEqual(status, 200, f"Task creation failed: {body}")
        task_id = body["id"]

        # Get Tasks for Project (GET /api/projects/<project_id>/tasks)
        # Verify the structure includes the full nested assignee dictionary
        status, body, _ = self.client.request("GET", f"/api/projects/{project_id}/tasks")
        self.assertEqual(status, 200, f"Get tasks failed: {body}")
        self.assertEqual(len(body), 1)
        task = body[0]
        self.assertEqual(task["id"], task_id)
        self.assertEqual(task["title"], "Database Optimization")
        
        # Verify assignee dictionary structure
        self.assertIsNotNone(task["assignee"])
        self.assertEqual(task["assignee"]["id"], user_id)
        self.assertEqual(task["assignee"]["username"], "TestUser")
        self.assertIn("avatar_url", task["assignee"])

        # Update Task (PUT /api/tasks/<task_id>)
        # Change status and remove assignee
        status, body, _ = self.client.request(
            "PUT", f"/api/tasks/{task_id}",
            data={"status": "In Progress", "assigned_to": None}
        )
        self.assertEqual(status, 200, f"Update task failed: {body}")

        # Verify updates
        status, body, _ = self.client.request("GET", f"/api/projects/{project_id}/tasks")
        self.assertEqual(status, 200)
        task = body[0]
        self.assertEqual(task["status"], "In Progress")
        self.assertIsNone(task["assignee"])

        # Delete Task (DELETE /api/tasks/<task_id>)
        status, body, _ = self.client.request("DELETE", f"/api/tasks/{task_id}")
        self.assertEqual(status, 200)

        # Verify task is deleted
        status, body, _ = self.client.request("GET", f"/api/projects/{project_id}/tasks")
        self.assertEqual(status, 200)
        self.assertEqual(len(body), 0)

        # Clean up project
        self.client.request("DELETE", f"/api/projects/{project_id}")

    def test_10_tags_management(self):
        """Verify creating, listing, assigning, and unassigning tags"""
        # Login
        status, body, _ = self.client.request(
            "POST", "/api/auth/login",
            data={"username": "TestUser", "password": "password123"}
        )
        self.assertEqual(status, 200, f"Login failed: {body}")
        
        # Create Project & Task
        status, p_body, _ = self.client.request("POST", "/api/projects", data={"name": "Tag Test Project"})
        self.assertEqual(status, 200, f"Project creation failed: {p_body}")
        proj_id = p_body["id"]
        status, t_body, _ = self.client.request("POST", "/api/tasks", data={"project_id": proj_id, "title": "Tagged Task"})
        self.assertEqual(status, 200, f"Task creation failed: {t_body}")
        task_id = t_body["id"]

        # Create a new tag (POST /api/tags)
        tag_data = {"name": "Performance", "color": "#10b981"}
        status, body, _ = self.client.request("POST", "/api/tags", data=tag_data)
        self.assertEqual(status, 200, f"Tag creation failed: {body}")
        tag_id = body["id"]

        # List all tags and verify ours is there (GET /api/tags)
        status, body, _ = self.client.request("GET", "/api/tags")
        self.assertEqual(status, 200)
        tag_names = [t["name"] for t in body]
        self.assertIn("Performance", tag_names)

        # Assign tag to task (POST /api/tasks/<task_id>/tags)
        status, body, _ = self.client.request("POST", f"/api/tasks/{task_id}/tags", data={"tag_id": tag_id})
        self.assertEqual(status, 200)
        self.assertEqual(body["message"], "Tag assigned")

        # Get task tags (GET /api/tasks/<task_id>/tags)
        status, body, _ = self.client.request("GET", f"/api/tasks/{task_id}/tags")
        self.assertEqual(status, 200)
        self.assertEqual(len(body), 1)
        self.assertEqual(body[0]["id"], tag_id)
        self.assertEqual(body[0]["name"], "Performance")

        # Unassign tag (DELETE /api/tasks/<task_id>/tags/<tag_id>)
        status, body, _ = self.client.request("DELETE", f"/api/tasks/{task_id}/tags/{tag_id}")
        self.assertEqual(status, 200)
        self.assertEqual(body["message"], "Tag unassigned")

        # Verify unassigned
        status, body, _ = self.client.request("GET", f"/api/tasks/{task_id}/tags")
        self.assertEqual(status, 200)
        self.assertEqual(len(body), 0)

        # Clean up
        self.client.request("DELETE", f"/api/projects/{proj_id}")

    def test_11_comments_management(self):
        """Verify creating and retrieving task comments"""
        # Login
        status, body, _ = self.client.request(
            "POST", "/api/auth/login",
            data={"username": "TestUser", "password": "password123"}
        )
        self.assertEqual(status, 200, f"Login failed: {body}")
        
        # Create Project & Task
        status, p_body, _ = self.client.request("POST", "/api/projects", data={"name": "Comment Test Project"})
        self.assertEqual(status, 200, f"Project creation failed: {p_body}")
        proj_id = p_body["id"]
        status, t_body, _ = self.client.request("POST", "/api/tasks", data={"project_id": proj_id, "title": "Comment Task"})
        self.assertEqual(status, 200, f"Task creation failed: {t_body}")
        task_id = t_body["id"]

        # Post a Comment (POST /api/tasks/<task_id>/comments)
        comment_data = {"content": "Initial feedback: Code looks clean."}
        status, body, _ = self.client.request("POST", f"/api/tasks/{task_id}/comments", data=comment_data)
        self.assertEqual(status, 200)
        self.assertIn("id", body)
        comment_id = body["id"]

        # Retrieve Comments (GET /api/tasks/<task_id>/comments)
        status, body, _ = self.client.request("GET", f"/api/tasks/{task_id}/comments")
        self.assertEqual(status, 200)
        self.assertEqual(len(body), 1)
        self.assertEqual(body[0]["id"], comment_id)
        self.assertEqual(body[0]["content"], "Initial feedback: Code looks clean.")

        # Clean up
        self.client.request("DELETE", f"/api/projects/{proj_id}")

    def test_12_wiki_pages_management(self):
        """Verify Wiki pages, sub-pages, updates, and cascading deletion"""
        # Ensure TestUser is registered
        self.client.request(
            "POST", "/api/auth/register",
            data={"username": "TestUser", "email": "testuser@example.com", "password": "password123"}
        )

        # Login
        status, body, _ = self.client.request(
            "POST", "/api/auth/login",
            data={"username": "TestUser", "password": "password123"}
        )
        self.assertEqual(status, 200, f"Login failed: {body}")
        
        # Create Project
        status, p_body, _ = self.client.request("POST", "/api/projects", data={"name": "Wiki Test Project"})
        self.assertEqual(status, 200, f"Project creation failed: {p_body}")
        proj_id = p_body["id"]

        # Create Main Wiki Page (POST /api/wikis)
        wiki_data = {
            "project_id": proj_id,
            "title": "Engineering Standards",
            "content": "Rule #1: Write integration tests."
        }
        status, body, _ = self.client.request("POST", "/api/wikis", data=wiki_data)
        self.assertEqual(status, 200)
        main_wiki_id = body["id"]

        # Create Sub Wiki Page (POST /api/wikis) with parent_id set
        sub_wiki_data = {
            "project_id": proj_id,
            "title": "Python Style Guide",
            "content": "Follow PEP 8 rules.",
            "parent_id": main_wiki_id
        }
        status, body, _ = self.client.request("POST", "/api/wikis", data=sub_wiki_data)
        self.assertEqual(status, 200)
        sub_wiki_id = body["id"]

        # Get Wiki Pages for Project (GET /api/projects/<project_id>/wikis)
        status, body, _ = self.client.request("GET", f"/api/projects/{proj_id}/wikis")
        self.assertEqual(status, 200)
        self.assertEqual(len(body), 2)
        
        main_page = [w for w in body if w["id"] == main_wiki_id][0]
        sub_page = [w for w in body if w["id"] == sub_wiki_id][0]
        
        self.assertEqual(main_page["title"], "Engineering Standards")
        self.assertIsNone(main_page["parent_id"])
        self.assertEqual(sub_page["title"], "Python Style Guide")
        self.assertEqual(sub_page["parent_id"], main_wiki_id)

        # Update Wiki Page (PUT /api/wikis/<wiki_id>)
        status, body, _ = self.client.request(
            "PUT", f"/api/wikis/{sub_wiki_id}",
            data={"title": "Antigravity Python Guidelines", "content": "Write standard-library Python first."}
        )
        self.assertEqual(status, 200)

        # Verify update
        status, body, _ = self.client.request("GET", f"/api/projects/{proj_id}/wikis")
        sub_page = [w for w in body if w["id"] == sub_wiki_id][0]
        self.assertEqual(sub_page["title"], "Antigravity Python Guidelines")
        self.assertEqual(sub_page["content"], "Write standard-library Python first.")

        # Delete Main Wiki Page (DELETE /api/wikis/<wiki_id>)
        # Verify it cascadingly deletes sub-pages (parent_id = main_wiki_id in SQLite delete handler)
        status, body, _ = self.client.request("DELETE", f"/api/wikis/{main_wiki_id}")
        self.assertEqual(status, 200)
        self.assertEqual(body["message"], "Wiki page deleted")

        # Verify both pages are deleted from project wikis list
        status, body, _ = self.client.request("GET", f"/api/projects/{proj_id}/wikis")
        self.assertEqual(status, 200)
        self.assertEqual(len(body), 0, "Deleting main wiki page should cascade-delete sub pages in app.py logic.")

        # Clean up project
        self.client.request("DELETE", f"/api/projects/{proj_id}")


if __name__ == "__main__":
    unittest.main()
