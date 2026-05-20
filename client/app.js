/**
 * Antigravity Nexus Project Manager Client App
 * --------------------------------------------
 * Core frontend module handling real-time view updates, state machines,
 * drag-and-drop boards, hierarchical wiki trees, slash commands markdown editing,
 * search indices, and API REST communication.
 */

const API_URL = 'http://localhost:8003/api';

// --- Global Application State ---
let projects = [];              // Local cache of system project objects
let templates = [];             // Dynamic templates for custom parameters
let currentView = 'dashboard';  // Active UI module: 'dashboard' or 'project'
let currentProjectId = null;    // ID of active project container
let currentProjectTab = 'kanban'; // Active project tab: 'kanban' or 'wiki'
let infoMinimized = false;      // Toggle state of collapsible description card
let globalTags = [];            // System tags for priority tagging
let activeTagFilter = null;     // Filtering tag ID (null for all)
const expandedWikiPages = new Set(); // Wiki nodes that are in expanded view
let activeWikiPageId = null;    // ID of active wiki detail document page
let currentProjectTasks = [];   // Cached tasks for slash mention referencing
let currentUser = null;         // Authenticated user object registry
let authMode = 'login';         // Auth overlay state machine: 'login' or 'register'

// --- Document Object Model Elements ---
const projectListEl = document.getElementById('project-list');
const viewContainerEl = document.getElementById('view-container');
const btnNewProject = document.getElementById('btn-new-project');
const modalOverlay = document.getElementById('modal-overlay');
const modalContent = document.getElementById('modal-content');

// --- API Communication Helper ---

/**
 * Base method executing asynchronous API requests to the Python HTTP REST server.
 * Ensures default JSON content headers are applied.
 * 
 * @param {string} endpoint - Target API path.
 * @param {string} [method='GET'] - HTTP operation method type (GET, POST, PUT, DELETE).
 * @param {Object|null} [body=null] - Object payload to serialize as JSON body.
 * @returns {Promise<Object|null>} Decoded server JSON data or null on error.
 */
async function fetchAPI(endpoint, method = 'GET', body = null) {
    const options = {
        method,
        headers: { 'Content-Type': 'application/json' }
    };
    if (body) options.body = JSON.stringify(body);
    
    try {
        const response = await fetch(`${API_URL}${endpoint}`, options);
        if (!response.ok) throw new Error('API Error');
        return await response.json();
    } catch (e) {
        console.error(e);
        return null;
    }
}

// --- Session & Authentication Controls ---

/**
 * Validates current session state against the auth credentials check route.
 * Renders registration/login cards or switches on main application features.
 * 
 * @returns {Promise<boolean>} Resolves True if user is authorized, False otherwise.
 */
async function checkAuthState() {
    const authOverlayContainer = document.getElementById('auth-overlay-container');
    const appContainer = document.getElementById('app-container');
    
    const user = await fetchAPI('/auth/me');
    if (!user) {
        currentUser = null;
        appContainer.classList.add('hidden');
        authOverlayContainer.classList.remove('hidden');
        renderGlassmorphicAuthOverlay();
        return false;
    } else {
        currentUser = user;
        authOverlayContainer.classList.add('hidden');
        authOverlayContainer.innerHTML = '';
        appContainer.classList.remove('hidden');
        
        // Fill profile badges using username initials
        const initials = currentUser.username.slice(0, 2).toUpperCase();
        
        const sidebarAvatar = document.getElementById('sidebar-avatar');
        const sidebarUsername = document.getElementById('sidebar-username');
        const sidebarEmail = document.getElementById('sidebar-email');
        const topbarAvatar = document.getElementById('topbar-avatar');
        const topbarUsername = document.getElementById('topbar-username');
        
        if (sidebarAvatar) sidebarAvatar.textContent = initials;
        if (sidebarUsername) sidebarUsername.textContent = currentUser.username;
        if (sidebarEmail) sidebarEmail.textContent = currentUser.email || '';
        if (topbarAvatar) topbarAvatar.textContent = initials;
        if (topbarUsername) topbarUsername.textContent = currentUser.username;
        
        lucide.createIcons();
        return true;
    }
}

/**
 * Render glassmorphic modal login or registration card forms.
 */
function renderGlassmorphicAuthOverlay() {
    const container = document.getElementById('auth-overlay-container');
    if (!container) return;
    
    if (authMode === 'login') {
        container.innerHTML = `
            <div class="auth-panel">
                <div style="display:flex; justify-content:center; align-items:center; gap:8px; margin-bottom: 16px; color: var(--accent-primary);">
                    <i data-lucide="layers" style="width: 36px; height: 36px;"></i>
                    <h2 style="margin: 0; background: none; -webkit-text-fill-color: initial; color: var(--accent-primary);">Nexus PM</h2>
                </div>
                <h2>Welcome Back</h2>
                <p>Sign in to resume managing your relational workspace</p>
                
                <form id="auth-form" onsubmit="event.preventDefault(); window.handleUserLogin();">
                    <div class="form-group">
                        <label for="auth-username">Username</label>
                        <input type="text" id="auth-username" class="form-control" placeholder="Enter your username" required autocomplete="username">
                    </div>
                    <div class="form-group" style="margin-bottom: 24px;">
                        <label for="auth-password">Password</label>
                        <input type="password" id="auth-password" class="form-control" placeholder="Enter your password" required autocomplete="current-password">
                    </div>
                    <button type="submit" class="btn-primary">
                        <i data-lucide="log-in"></i> Sign In
                    </button>
                </form>
                
                <p class="auth-switch-text">
                    New to Nexus? <a href="javascript:void(0)" onclick="window.switchAuthMode('register')">Create an account</a>
                </p>
            </div>
        `;
    } else {
        container.innerHTML = `
            <div class="auth-panel">
                <div style="display:flex; justify-content:center; align-items:center; gap:8px; margin-bottom: 16px; color: var(--accent-primary);">
                    <i data-lucide="layers" style="width: 36px; height: 36px;"></i>
                    <h2 style="margin: 0; background: none; -webkit-text-fill-color: initial; color: var(--accent-primary);">Nexus PM</h2>
                </div>
                <h2>Get Started</h2>
                <p>Create a secure account to define structure and assign tasks</p>
                
                <form id="auth-form" onsubmit="event.preventDefault(); window.handleUserRegister();">
                    <div class="form-group">
                        <label for="auth-username">Username</label>
                        <input type="text" id="auth-username" class="form-control" placeholder="e.g. coder_neo" required autocomplete="username">
                    </div>
                    <div class="form-group">
                        <label for="auth-email">Email Address</label>
                        <input type="email" id="auth-email" class="form-control" placeholder="e.g. user@example.com" required autocomplete="email">
                    </div>
                    <div class="form-group" style="margin-bottom: 24px;">
                        <label for="auth-password">Password</label>
                        <input type="password" id="auth-password" class="form-control" placeholder="Choose a secure password" required autocomplete="new-password">
                    </div>
                    <button type="submit" class="btn-primary">
                        <i data-lucide="user-plus"></i> Create Account
                    </button>
                </form>
                
                <p class="auth-switch-text">
                    Already have an account? <a href="javascript:void(0)" onclick="window.switchAuthMode('login')">Sign in instead</a>
                </p>
            </div>
        `;
    }
    lucide.createIcons();
}

/**
 * Toggle the auth overlay state machine mode.
 * 
 * @param {string} mode - 'login' or 'register'.
 */
window.switchAuthMode = (mode) => {
    authMode = mode;
    renderGlassmorphicAuthOverlay();
};

/**
 * Handle form submission logging the user in. Sets HttpOnly cookies asynchronously.
 */
window.handleUserLogin = async () => {
    const username = document.getElementById('auth-username').value;
    const password = document.getElementById('auth-password').value;
    if (!username || !password) return;
    
    const res = await fetchAPI('/auth/login', 'POST', { username, password });
    if (res && res.user) {
        const authorized = await checkAuthState();
        if (authorized) {
            await resumeAppFetchesAndRouting();
        }
    } else {
        alert('Invalid username or password. Please try again.');
    }
};

/**
 * Handle registration form submissions to sign up a new user.
 */
window.handleUserRegister = async () => {
    const username = document.getElementById('auth-username').value;
    const email = document.getElementById('auth-email').value;
    const password = document.getElementById('auth-password').value;
    if (!username || !email || !password) return;
    
    const res = await fetchAPI('/auth/register', 'POST', { username, email, password });
    if (res && res.message) {
        alert('Registration successful! Please sign in with your credentials.');
        authMode = 'login';
        renderGlassmorphicAuthOverlay();
    } else {
        alert('Registration failed. Username or email might be taken, or invalid input.');
    }
};

/**
 * Perform signout processes clearing application states and invalidating session token records.
 */
window.handleUserLogout = async () => {
    if (confirm('Are you sure you want to sign out?')) {
        await fetchAPI('/auth/logout', 'POST');
        currentUser = null;
        window.location.hash = 'dashboard';
        await checkAuthState();
    }
};

/**
 * Pre-load primary database elements upon successful user authentication before running hash router.
 */
async function resumeAppFetchesAndRouting() {
    await loadTemplates();
    await loadProjects();
    globalTags = await fetchAPI('/tags') || [];
    handleRoute();
}

// --- App Initialization ---

/**
 * Entrypoint bootstrap routine triggered on DOM content ready state.
 */
async function init() {
    lucide.createIcons();
    
    // Check session authentication status
    const authorized = await checkAuthState();
    if (authorized) {
        await resumeAppFetchesAndRouting();
    }
    
    // Listen for hash address changes
    window.addEventListener('hashchange', handleRoute);

    // Attach static triggers
    btnNewProject.addEventListener('click', showNewProjectModal);
    
    modalOverlay.addEventListener('click', (e) => {
        if (e.target === modalOverlay) closeModal();
    });

    const tagModalOverlay = document.getElementById('tag-modal-overlay');
    if (tagModalOverlay) {
        tagModalOverlay.addEventListener('click', (e) => {
            if (e.target === tagModalOverlay) window.closeTagModal();
        });
    }
}

/**
 * Evaluate window hash changes to update application views.
 */
function handleRoute() {
    const hash = window.location.hash.slice(1) || 'dashboard';
    const parts = hash.split('/');
    
    if (parts[0] === 'dashboard') {
        currentView = 'dashboard';
        currentProjectId = null;
        renderDashboard();
    } else if (parts[0] === 'project' && parts[1]) {
        currentView = 'project';
        currentProjectId = parts[1];
        if (parts[2]) currentProjectTab = parts[2];
        
        if (parts[2] === 'wiki') {
            if (parts[3]) {
                activeWikiPageId = parseInt(parts[3]);
            } else {
                activeWikiPageId = null;
            }
        } else {
            activeWikiPageId = null;
        }
        
        renderProjectView();
    }
    
    updateSidebarActiveState();
}

// --- Navigation Sidebar Operations ---

/**
 * Fetch project lists and update sidebar controls.
 */
async function loadProjects() {
    projects = await fetchAPI('/projects') || [];
    renderSidebarProjects();
}

/**
 * Load system layout project templates.
 */
async function loadTemplates() {
    templates = await fetchAPI('/templates') || [];
}

/**
 * Renders project list elements in the sidebar.
 */
function renderSidebarProjects() {
    projectListEl.innerHTML = projects.map(p => `
        <li>
            <a href="#project/${p.id}/kanban" id="nav-proj-${p.id}">
                <i data-lucide="folder"></i> ${escapeHTML(p.name)}
            </a>
        </li>
    `).join('');
    lucide.createIcons();
    updateSidebarActiveState();
}

/**
 * Highlight active section in navigation sidebar based on current routing states.
 */
function updateSidebarActiveState() {
    document.querySelectorAll('.sidebar-nav a').forEach(a => a.classList.remove('active'));
    if (currentView === 'dashboard') {
        document.getElementById('nav-dashboard')?.classList.add('active');
    } else if (currentView === 'project' && currentProjectId) {
        document.getElementById(`nav-proj-${currentProjectId}`)?.classList.add('active');
    }
}

// --- Dashboard Component ---

/**
 * Renders the dashboard module. Includes project status boards or shows helpful onboarding message cards.
 */
function renderDashboard() {
    const columns = ['Planning', 'Active', 'Completed', 'Archived'];
    
    if (projects.length === 0) {
        viewContainerEl.innerHTML = `
            <div class="view-header">
                <h1>Projects Board</h1>
            </div>
            <div class="empty-state-card">
                <div class="empty-state-icon">
                    <i data-lucide="layers" style="width: 32px; height: 32px;"></i>
                </div>
                <h2>Welcome to Nexus PM</h2>
                <p>Nexus is a relational, template-driven workspace designed to organize your work beautifully. Let's get started by creating your very first project or defining custom templates!</p>
                <div class="empty-state-actions">
                    <button class="btn-primary" onclick="showNewProjectModal()">
                        <i data-lucide="plus"></i> Create Blank Project
                    </button>
                    <button class="btn-secondary" onclick="showSettingsModal()">
                        <i data-lucide="settings"></i> Manage Templates
                    </button>
                </div>
            </div>
        `;
        lucide.createIcons();
        return;
    }
    
    viewContainerEl.innerHTML = `
        <div class="view-header">
            <h1>Projects Board</h1>
            <button class="btn-primary" onclick="showNewProjectModal()">
                <i data-lucide="plus"></i> New Project
            </button>
        </div>
        <div class="kanban-board">
            ${columns.map(col => `
                <div class="kanban-column" ondrop="dropProject(event, '${col}')" ondragover="allowDrop(event)" ondragenter="dragEnter(event)" ondragleave="dragLeave(event)">
                    <div class="kanban-column-header">
                        ${col} <span style="color: var(--text-secondary); font-size: 0.8em">${projects.filter(p => (p.status || 'Planning') === col).length}</span>
                    </div>
                    <div class="kanban-column-content">
                        ${projects.filter(p => (p.status || 'Planning') === col).map(p => `
                            <div class="task-card project-card" draggable="true" ondragstart="dragProject(event, ${p.id})" ondragend="dragEnd(event)" onclick="window.location.hash='project/${p.id}/kanban'">
                                <h4>${escapeHTML(p.name)}</h4>
                                <p>${escapeHTML(p.description || '')}</p>
                            </div>
                        `).join('')}
                    </div>
                </div>
            `).join('')}
        </div>
    `;
    lucide.createIcons();
}

/**
 * Handle initial project card drag event sequence.
 */
window.dragProject = (ev, id) => { 
    ev.dataTransfer.setData("text/plain", JSON.stringify({ type: 'project', id }));
    ev.dataTransfer.effectAllowed = "move";
    ev.target.classList.add('dragging');
};

/**
 * Perform project status transitions when cards are dropped onto target status columns.
 */
window.dropProject = async (ev, status) => {
    ev.preventDefault();
    document.querySelectorAll('.kanban-column').forEach(el => el.classList.remove('drag-over'));
    
    const dataStr = ev.dataTransfer.getData("text/plain");
    if (!dataStr) return;
    try {
        const dragData = JSON.parse(dataStr);
        if (dragData.type !== 'project') return;
        
        const draggedId = parseInt(dragData.id);
        const column = ev.currentTarget;
        const columnContent = column.querySelector('.kanban-column-content');
        if (!columnContent) return;
        
        const cards = Array.from(columnContent.querySelectorAll('.project-card'));
        
        let insertIdx = cards.length;
        for (let i = 0; i < cards.length; i++) {
            const rect = cards[i].getBoundingClientRect();
            const cardMidY = rect.top + rect.height / 2;
            if (ev.clientY < cardMidY) {
                insertIdx = i;
                break;
            }
        }
        
        // Filter out the dragged project from target status list
        const targetProjects = projects.filter(p => (p.status || 'Planning') === status && p.id !== draggedId);
        const draggedProj = projects.find(p => p.id === draggedId);
        if (!draggedProj) return;
        
        draggedProj.status = status;
        targetProjects.splice(insertIdx, 0, draggedProj);
        
        const otherProjects = projects.filter(p => (p.status || 'Planning') !== status);
        const newProjectsOrder = [...otherProjects, ...targetProjects];
        const projectIds = newProjectsOrder.map(p => p.id);
        
        await fetchAPI(`/projects/${draggedId}`, 'PUT', { status });
        await fetchAPI('/projects/reorder', 'PUT', { project_ids: projectIds });
        
        await loadProjects();
        if (currentView === 'dashboard') renderDashboard();
    } catch (e) {
        console.error("Error during dropProject:", e);
    }
};

// --- Project Layout Framework ---

/**
 * Render complete project board structure including status sheets, custom field arrays, and child view grids.
 */
async function renderProjectView() {
    const project = projects.find(p => p.id == currentProjectId);
    if (!project) return;
    
    currentProjectTasks = await fetchAPI(`/projects/${currentProjectId}/tasks`) || [];
    
    const template = templates.find(t => t.id == project.template_id);
    let fields = [];
    if (template) {
        try { fields = JSON.parse(template.fields); } catch(e) {}
    }
    
    let customData = {};
    try { customData = JSON.parse(project.custom_fields || '{}'); } catch(e) {}

    viewContainerEl.innerHTML = `
        <div class="view-header" style="margin-bottom: 16px;">
            <input type="text" id="project-name-edit" value="${escapeHTML(project.name)}" style="font-size: 2rem; font-weight: bold; background: transparent; border: 1px dashed transparent; border-bottom: 1px dashed var(--border-color); padding: 4px 8px; color: var(--text-primary); width: 100%; outline: none;" onfocus="this.style.borderColor='var(--primary-color)'" onblur="this.style.borderColor='var(--border-color)'">
        </div>
        
        <div style="background: var(--bg-secondary); border: 1px solid var(--border-color); border-radius: var(--radius-lg); margin-bottom: 24px;">
            <div style="padding: 16px 24px; display: flex; justify-content: space-between; align-items: center; cursor: pointer; user-select: none; border-bottom: ${infoMinimized ? 'none' : '1px solid var(--border-color)'};" onclick="toggleInfo()" id="info-header-area">
                <h3 style="margin: 0; font-size: 1.1rem; display: inline-flex; align-items: center; gap: 4px;">
                    Project Info
                    <span class="tooltip-container" onclick="event.stopPropagation()">
                        <i data-lucide="help-circle" class="help-icon" style="width:14px; height:14px;"></i>
                        <span class="tooltip-bubble" style="font-weight: normal; text-transform: none; text-align: left;">Fields are editable in real-time. Custom parameters can be injected via templates in Settings.</span>
                    </span>
                    ${template ? `<span style="font-size:0.8rem; color:var(--text-secondary); font-weight:normal; margin-left: 8px;">(Template: ${escapeHTML(template.name)})</span>` : ''}
                </h3>
                <i id="info-toggle-icon" data-lucide="${infoMinimized ? 'chevron-down' : 'chevron-up'}"></i>
            </div>
            
            <div id="info-content-area" style="padding: 24px; display: ${infoMinimized ? 'none' : 'block'};">
                <div style="margin-bottom: 24px;">
                    <label style="display:block; color:var(--text-secondary); margin-bottom: 8px; font-size: 0.9rem;">Description</label>
                    <textarea id="project-desc-edit" class="form-control" style="min-height: 80px; width: 100%; resize: vertical; margin-bottom: 8px;">${escapeHTML(project.description || '')}</textarea>
                </div>
                
                ${fields.length > 0 ? `
                    <h4 style="margin-bottom: 16px; border-bottom: 1px solid var(--border-color); padding-bottom: 8px;">Custom Fields</h4>
                    <div id="custom-fields-form" style="display: grid; grid-template-columns: repeat(auto-fill, minmax(250px, 1fr)); gap: 16px;">
                        ${fields.map(f => {
                            const val = customData[f.name] || '';
                            let inputHtml = '';
                            let descHtml = '';
                            if (f.type === 'date') {
                                inputHtml = `<input type="date" id="cf-${escapeHTML(f.name)}" class="form-control" value="${escapeHTML(val)}">`;
                                descHtml = `<span class="field-desc">Select a valid calendar date.</span>`;
                            } else if (f.type === 'number') {
                                inputHtml = `<input type="number" id="cf-${escapeHTML(f.name)}" class="form-control" value="${escapeHTML(val)}">`;
                                descHtml = `<span class="field-desc">Enter a numerical value.</span>`;
                            } else {
                                inputHtml = `<input type="text" id="cf-${escapeHTML(f.name)}" class="form-control" value="${escapeHTML(val)}">`;
                                descHtml = `<span class="field-desc">Standard text field.</span>`;
                            }
                            return `
                                <div class="form-group" style="margin-bottom:0;">
                                    <label>${escapeHTML(f.name)}</label>
                                    ${inputHtml}
                                    ${descHtml}
                                </div>
                            `;
                        }).join('')}
                    </div>
                    <div style="margin-top: 16px; text-align: right;">
                        <button class="btn-primary" onclick="saveProjectInfo()">
                            <i data-lucide="save"></i> Save Info
                        </button>
                    </div>
                ` : `
                    <div style="margin-top: 16px; text-align: right;">
                        <button class="btn-primary" onclick="saveProjectInfo()">
                            <i data-lucide="save"></i> Save Info
                        </button>
                    </div>
                `}
            </div>
        </div>

        <div class="project-tabs">
            <div class="tab ${currentProjectTab === 'kanban' ? 'active' : ''}" onclick="window.location.hash='project/${project.id}/kanban'">Kanban Board</div>
            <div class="tab ${currentProjectTab === 'wiki' ? 'active' : ''}" onclick="window.location.hash='project/${project.id}/wiki'">Wiki & Docs</div>
        </div>
        <div id="project-content-area" style="height: calc(100% - 250px);"></div>
    `;
    
    if (currentProjectTab === 'kanban') {
        await renderKanbanBoard();
    } else if (currentProjectTab === 'wiki') {
        await renderWikiView();
    }
    lucide.createIcons();
}

/**
 * Toggle collapse and expand views of project details info cards.
 */
window.toggleInfo = () => {
    infoMinimized = !infoMinimized;
    const content = document.getElementById('info-content-area');
    const icon = document.getElementById('info-toggle-icon');
    const header = document.getElementById('info-header-area');
    if(infoMinimized) {
        content.style.display = 'none';
        icon.setAttribute('data-lucide', 'chevron-down');
        header.style.borderBottom = 'none';
    } else {
        content.style.display = 'block';
        icon.setAttribute('data-lucide', 'chevron-up');
        header.style.borderBottom = '1px solid var(--border-color)';
    }
    lucide.createIcons();
};

// --- Kanban Components & Interaction ---

/**
 * Generates badge markers reflecting task proximity to deadlines (overdue, soon, or calendar date).
 * 
 * @param {string} dueDateStr - ISO date string (YYYY-MM-DD).
 * @returns {string} Compiled HTML badge markup.
 */
function getDueDateBadge(dueDateStr) {
    if (!dueDateStr) return '';
    const dueDate = new Date(dueDateStr + 'T23:59:59');
    const now = new Date();
    const dueTime = new Date(dueDate.getFullYear(), dueDate.getMonth(), dueDate.getDate()).getTime();
    const nowTime = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const diffDays = Math.ceil((dueTime - nowTime) / (1000 * 60 * 60 * 24));
    
    let dueClass = '';
    let label = dueDateStr;
    if (diffDays < 0) {
        dueClass = 'overdue';
        label = `Overdue (${dueDateStr})`;
    } else if (diffDays <= 3) {
        dueClass = 'soon';
        label = `Due Soon (${dueDateStr})`;
    }
    return `<span class="due-date-badge ${dueClass}"><i data-lucide="calendar"></i> ${escapeHTML(label)}</span>`;
}

/**
 * Custom text parser swapping task relational brackets [[Task:123]] into interactive link bubbles.
 * 
 * @param {string} html - Raw Markdown output HTML.
 * @returns {string} Processed HTML payload embedding click-to-edit task tags.
 */
function parseTaskMentions(html) {
    return html.replace(/\[\[Task:(\d+)\]\]/g, (match, taskId) => {
        const task = currentProjectTasks.find(t => t.id == taskId);
        const title = task ? task.title : `Task #${taskId}`;
        return `<span class="wiki-task-badge" onclick="window.editTaskModal(${taskId})"><i data-lucide="check-square" style="width: 12px; height: 12px; margin-right: 4px; display: inline-block; vertical-align: middle;"></i>${escapeHTML(title)}</span>`;
    });
}

/**
 * Render Markdown content utilizing the imported marked library alongside custom task bracket parsers.
 * 
 * @param {string} content - Markdown markup content raw text block.
 * @returns {string} Safe HTML payload string.
 */
function renderMarkdown(content) {
    if(!content) return '';
    const rawHtml = marked.parse(content);
    const parsedHtml = parseTaskMentions(rawHtml);
    return `<div class="markdown-body">${parsedHtml}</div>`;
}

/**
 * Complete rebuild process rendering Kanban status sheets with custom tag filters, priority indicators, and progress meters.
 */
async function renderKanbanBoard() {
    const tasks = await fetchAPI(`/projects/${currentProjectId}/tasks`) || [];
    currentProjectTasks = tasks; // Cache updates for mentions dropdown checks
    const container = document.getElementById('project-content-area');
    
    const columns = ['To Do', 'In Progress', 'Review', 'Done'];
    
    const columnDescriptions = {
        'To Do': 'Tasks that are drafted and ready to be started.',
        'In Progress': 'Active workloads currently being tackled.',
        'Review': 'Peer reviews, testing, or quality approvals.',
        'Done': 'Fully implemented and accepted milestones.'
    };

    // Filter cards if active filters are selected
    let filteredTasks = tasks;
    if (activeTagFilter !== null) {
        filteredTasks = tasks.filter(t => t.tags && t.tags.some(tag => tag.id === activeTagFilter));
    }
    
    container.innerHTML = `
        <div style="margin-bottom: 16px; display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 16px;">
            <button class="btn-primary" onclick="showNewTaskModal()">
                <i data-lucide="plus"></i> Add Task
            </button>
            <div class="filter-bar" style="margin-bottom: 0;">
                <span class="filter-title" style="display:inline-flex; align-items:center;">
                    Filter by Tag
                    <span class="tooltip-container">
                        <i data-lucide="help-circle" class="help-icon" style="width:12px; height:12px;"></i>
                        <span class="tooltip-bubble">Limits the cards visible below to only those carrying the selected tag pill. Click 'All' to clear filters.</span>
                    </span>:
                </span>
                <span class="filter-tag ${activeTagFilter === null ? 'active' : ''}" onclick="window.toggleTagFilter(null)" style="background: rgba(255,255,255,0.1); color: var(--text-primary);">All</span>
                ${globalTags.map(tag => `
                    <span class="filter-tag ${activeTagFilter === tag.id ? 'active' : ''}" onclick="window.toggleTagFilter(${tag.id})" style="background: ${tag.color}; color: #fff;">
                        ${escapeHTML(tag.name)}
                    </span>
                `).join('')}
            </div>
        </div>
        <div class="kanban-board">
            ${columns.map(col => {
                const columnCards = filteredTasks.filter(t => t.status === col);
                
                const cardsHTML = columnCards.length > 0 
                    ? columnCards.map(t => {
                        const priorityClass = (t.priority || 'Medium').toLowerCase();
                        const priorityBadge = `<span class="priority-badge ${priorityClass}">${escapeHTML(t.priority || 'Medium')}</span>`;
                        
                        // Formulate check progress bar
                        let subtasksList = [];
                        try { subtasksList = JSON.parse(t.subtasks || '[]'); } catch(e) {}
                        let progressHTML = '';
                        if (subtasksList.length > 0) {
                            const completedCount = subtasksList.filter(st => st.completed).length;
                            const totalCount = subtasksList.length;
                            const percent = Math.round((completedCount / totalCount) * 100);
                            progressHTML = `
                                <div class="progress-container">
                                    <div class="progress-info">
                                        <span>Checklist</span>
                                        <span>${completedCount}/${totalCount} (${percent}%)</span>
                                    </div>
                                    <div class="progress-bar-bg">
                                        <div class="progress-bar-fill" style="width: ${percent}%;"></div>
                                    </div>
                                </div>
                            `;
                        }
                        
                        // Tag pills
                        const tagPills = (t.tags || []).map(tag => `
                            <span class="tag-pill" style="background: ${tag.color};">
                                ${escapeHTML(tag.name)}
                            </span>
                        `).join('');
                        const tagsContainer = t.tags && t.tags.length > 0 ? `<div class="task-tags">${tagPills}</div>` : '';
                        
                        // User assignment bubbles
                        let assigneeHTML = '';
                        if (t.assignee && typeof t.assignee === 'object') {
                            const name = t.assignee.username || '';
                            const initials = name ? name.slice(0, 2).toUpperCase() : '??';
                            const email = t.assignee.email || '';
                            const avatarUrl = t.assignee.avatar_url;
                            
                            if (avatarUrl) {
                                assigneeHTML = `
                                    <div class="assignee-avatar-bubble tooltip-container" style="width: 24px; height: 24px; font-size: 0.65rem;" onclick="event.stopPropagation();">
                                        <img src="${escapeHTML(avatarUrl)}" alt="${escapeHTML(name)}">
                                        <span class="tooltip-bubble" style="bottom: 140%; text-transform: none; text-align: left;">Assignee: ${escapeHTML(name)} (${escapeHTML(email)})</span>
                                    </div>
                                `;
                            } else {
                                assigneeHTML = `
                                    <div class="assignee-avatar-bubble tooltip-container" style="width: 24px; height: 24px; font-size: 0.65rem;" onclick="event.stopPropagation();">
                                        ${escapeHTML(initials)}
                                        <span class="tooltip-bubble" style="bottom: 140%; text-transform: none; text-align: left;">Assignee: ${escapeHTML(name)} (${escapeHTML(email)})</span>
                                    </div>
                                `;
                            }
                        } else {
                            assigneeHTML = `
                                <div class="assignee-avatar-bubble unassigned tooltip-container" style="width: 24px; height: 24px; font-size: 0.65rem;" onclick="event.stopPropagation(); window.editTaskModal(${t.id})">
                                    <i data-lucide="user" style="width: 12px; height: 12px;"></i>
                                    <span class="tooltip-bubble" style="bottom: 140%; text-transform: none; text-align: left;">Click to assign a team member</span>
                                </div>
                            `;
                        }

                        return `
                            <div class="task-card priority-${priorityClass}" draggable="true" ondragstart="dragTask(event, ${t.id})" ondragend="dragEnd(event)" onclick="window.editTaskModal(${t.id})">
                                <div style="display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 8px;">
                                    ${priorityBadge}
                                </div>
                                <h4 style="margin-top: 4px;">${escapeHTML(t.title)}</h4>
                                <p style="margin-bottom: 8px;">${escapeHTML(t.description || '')}</p>
                                ${progressHTML}
                                <div style="display: flex; flex-direction: column; gap: 4px; margin-bottom: 8px;">
                                    ${getDueDateBadge(t.due_date)}
                                    ${tagsContainer}
                                </div>
                                <div class="task-card-footer">
                                    <span style="font-size: 0.75rem; color: var(--text-secondary);">Task #${t.id}</span>
                                    ${assigneeHTML}
                                </div>
                            </div>
                        `;
                    }).join('')
                    : `
                        <div class="empty-column-placeholder">
                            <i data-lucide="info" style="width: 14px; height: 14px; margin-bottom: 6px; display:block; margin-left:auto; margin-right:auto; opacity: 0.5;"></i>
                            Drag tasks here or add a new card to start.
                        </div>
                    `;

                return `
                    <div class="kanban-column" ondrop="dropTask(event, '${col}')" ondragover="allowDrop(event)" ondragenter="dragEnter(event)" ondragleave="dragLeave(event)">
                        <div class="kanban-column-header" style="display:flex; justify-content:space-between; align-items:center;">
                            <span style="display:inline-flex; align-items:center;">
                                ${col}
                                <span class="tooltip-container">
                                    <i data-lucide="help-circle" class="help-icon" style="width:14px; height:14px;"></i>
                                    <span class="tooltip-bubble">${columnDescriptions[col]}</span>
                                </span>
                            </span>
                            <span style="color: var(--text-secondary); font-size: 0.8em">${columnCards.length}</span>
                        </div>
                        <div class="kanban-column-content">
                            ${cardsHTML}
                        </div>
                    </div>
                `;
            }).join('')}
        </div>
    `;
    lucide.createIcons();
}

/**
 * Handle tag filter selection toggle actions.
 * 
 * @param {number|null} tagId - ID of filtering tag pill, or null to clear.
 */
window.toggleTagFilter = (tagId) => {
    if (activeTagFilter === tagId) {
        activeTagFilter = null;
    } else {
        activeTagFilter = tagId;
    }
    renderKanbanBoard();
};

window.dragTask = (ev, id) => { 
    ev.dataTransfer.setData("text/plain", JSON.stringify({ type: 'task', id }));
    ev.dataTransfer.effectAllowed = "move";
    ev.target.classList.add('dragging');
};

window.dragEnd = (ev) => {
    ev.target.classList.remove('dragging');
    document.querySelectorAll('.kanban-column').forEach(el => el.classList.remove('drag-over'));
};

window.dragEnter = (ev) => {
    ev.preventDefault();
    ev.currentTarget.classList.add('drag-over');
};

window.dragLeave = (ev) => {
    const column = ev.currentTarget;
    if (!ev.relatedTarget || !column.contains(ev.relatedTarget)) {
        column.classList.remove('drag-over');
    }
};

window.allowDrop = (ev) => {
    ev.preventDefault();
    ev.dataTransfer.dropEffect = "move";
};

/**
 * Perform task status transformations when board task cards are dragged and dropped.
 */
window.dropTask = async (ev, status) => {
    ev.preventDefault();
    document.querySelectorAll('.kanban-column').forEach(el => el.classList.remove('drag-over'));
    
    const dataStr = ev.dataTransfer.getData("text/plain");
    if (!dataStr) return;
    try {
        const dragData = JSON.parse(dataStr);
        if (dragData.type !== 'task') return;
        
        const draggedId = parseInt(dragData.id);
        const column = ev.currentTarget;
        const columnContent = column.querySelector('.kanban-column-content');
        if (!columnContent) return;
        
        const cards = Array.from(columnContent.querySelectorAll('.task-card'));
        
        let insertIdx = cards.length;
        for (let i = 0; i < cards.length; i++) {
            const rect = cards[i].getBoundingClientRect();
            const cardMidY = rect.top + rect.height / 2;
            if (ev.clientY < cardMidY) {
                insertIdx = i;
                break;
            }
        }
        
        const targetTasks = currentProjectTasks.filter(t => t.status === status && t.id !== draggedId);
        const draggedTask = currentProjectTasks.find(t => t.id === draggedId);
        if (!draggedTask) return;
        
        draggedTask.status = status;
        targetTasks.splice(insertIdx, 0, draggedTask);
        
        const taskIds = targetTasks.map(t => t.id);
        
        await fetchAPI('/tasks/reorder', 'PUT', { task_ids: taskIds, status });
        await renderKanbanBoard();
    } catch (e) {
        console.error("Error during dropTask:", e);
    }
};

// --- Relational Wiki System ---

/**
 * Formulate hierarchical tree matrices based on wiki parent_id variables.
 * 
 * @param {Array<Object>} wikis - Array of wiki database records.
 * @returns {Array<Object>} Nest-arranged parent objects.
 */
function buildWikiTree(wikis) {
    const map = {};
    const roots = [];
    
    wikis.forEach(w => {
        map[w.id] = { ...w, children: [] };
    });
    
    wikis.forEach(w => {
        const item = map[w.id];
        if (w.parent_id && map[w.parent_id]) {
            map[w.parent_id].children.push(item);
        } else {
            roots.push(item);
        }
    });
    
    return roots;
}

/**
 * Dynamic recursive builder compiling HTML segments for tree navigation pages.
 * 
 * @param {Object} node - Relational wiki page object node.
 * @param {number|null} activePageId - ID of currently active wiki detail page.
 * @returns {string} Compiled HTML tree nodes.
 */
function renderWikiTreeNode(node, activePageId) {
    const hasChildren = node.children && node.children.length > 0;
    const isExpanded = expandedWikiPages.has(node.id);
    const chevronIcon = isExpanded ? 'chevron-down' : 'chevron-right';
    
    let childrenHTML = '';
    if (hasChildren && isExpanded) {
        childrenHTML = `
            <div class="wiki-tree-children">
                ${node.children.map(child => renderWikiTreeNode(child, activePageId)).join('')}
            </div>
        `;
    }
    
    return `
        <div class="wiki-tree-item" id="wiki-tree-node-${node.id}">
            <div class="wiki-tree-row ${node.id === activePageId ? 'active' : ''}" style="display: flex; justify-content: space-between; align-items: center;">
                <div style="display: flex; align-items: center; gap: 4px; flex: 1; overflow: hidden;" onclick="window.handleWikiClick(${node.id})">
                    ${hasChildren ? `
                        <span class="wiki-toggle-btn" onclick="window.toggleWikiNode(event, ${node.id})">
                            <i data-lucide="${chevronIcon}" style="width:14px; height:14px;"></i>
                        </span>
                    ` : '<span style="width: 18px;"></span>'}
                    <i data-lucide="file-text" style="width:14px; height:14px; min-width:14px; color: var(--accent-primary);"></i>
                    <span style="white-space: nowrap; overflow: hidden; text-overflow: ellipsis; font-size: 0.85rem;">${escapeHTML(node.title)}</span>
                </div>
                <div class="wiki-tree-actions" style="display: flex; gap: 4px; margin-left: 8px;">
                    <button class="icon-btn" onclick="window.showAddChildWikiModal(event, ${node.id})" title="Add child page" style="padding: 2px;">
                        <i data-lucide="plus" style="width:12px; height:12px;"></i>
                    </button>
                    <button class="icon-btn" onclick="window.deleteWikiPageDirect(event, ${node.id})" title="Delete page" style="padding: 2px; color: var(--danger);">
                        <i data-lucide="trash-2" style="width:12px; height:12px;"></i>
                    </button>
                </div>
            </div>
            ${childrenHTML}
        </div>
    `;
}

/**
 * Route wiki content displays when tree items are clicked.
 */
window.handleWikiClick = (id) => {
    window.location.hash = `project/${currentProjectId}/wiki/${id}`;
};

/**
 * Expand or collapse child page hierarchies in the navigation list.
 */
window.toggleWikiNode = (event, id) => {
    event.stopPropagation();
    if (expandedWikiPages.has(id)) {
        expandedWikiPages.delete(id);
    } else {
        expandedWikiPages.add(id);
    }
    renderWikiView();
};

/**
 * Display the creation form overlay targeted to creating child pages under parents.
 */
window.showAddChildWikiModal = (event, parentId) => {
    event.stopPropagation();
    openModal(`
        <div class="modal-header">
            <h3>New Child Wiki Page</h3>
            <button class="icon-btn" onclick="closeModal()"><i data-lucide="x"></i></button>
        </div>
        <div class="modal-body">
            <div class="form-group">
                <label>Page Title</label>
                <input type="text" id="w-title" class="form-control" autocomplete="off">
            </div>
            <div class="form-group">
                <label>Content (Markdown)</label>
                <textarea id="w-content" class="form-control" style="min-height:200px; font-family:monospace;"></textarea>
            </div>
        </div>
        <div class="modal-footer">
            <button class="btn-secondary" onclick="closeModal()">Cancel</button>
            <button class="btn-primary" onclick="submitNewWikiWithParent(${parentId})">Save</button>
        </div>
    `);
    
    const textarea = document.getElementById('w-content');
    if (textarea) attachSlashCommands(textarea);
    
    document.getElementById('w-title').focus();
};

/**
 * Post a child page document under a designated parent page index.
 */
window.submitNewWikiWithParent = async (parentId) => {
    const title = document.getElementById('w-title').value;
    const content = document.getElementById('w-content').value;
    if (!title) return;
    
    const res = await fetchAPI('/wikis', 'POST', { project_id: currentProjectId, title, content, parent_id: parentId });
    closeModal();
    if (parentId) expandedWikiPages.add(parentId);
    if (res && res.id) {
        activeWikiPageId = res.id;
        window.location.hash = `project/${currentProjectId}/wiki/${res.id}`;
    } else {
        renderWikiView();
    }
};

/**
 * Remove a wiki document page. Triggers cascading deletions on matching children database indexes.
 */
window.deleteWikiPageDirect = async (event, id) => {
    event.stopPropagation();
    if (confirm('Are you sure you want to delete this page? Note that this will also delete all direct child pages.')) {
        await fetchAPI(`/wikis/${id}`, 'DELETE');
        if (activeWikiPageId == id) {
            activeWikiPageId = null;
            window.location.hash = `project/${currentProjectId}/wiki`;
        } else {
            renderWikiView();
        }
    }
};

/**
 * Recompile and display documentation layouts with sidebar hierarchical trees.
 */
async function renderWikiView() {
    const wikis = await fetchAPI(`/projects/${currentProjectId}/wikis`) || [];
    currentProjectTasks = await fetchAPI(`/projects/${currentProjectId}/tasks`) || []; // Ensure tasks cache is loaded
    const container = document.getElementById('project-content-area');
    
    if (activeWikiPageId === null && wikis.length > 0) {
        activeWikiPageId = wikis[0].id;
    }
    
    if (activeWikiPageId !== null) {
        const activeWiki = wikis.find(w => w.id == activeWikiPageId);
        if (activeWiki) {
            let parentId = activeWiki.parent_id;
            while (parentId) {
                expandedWikiPages.add(parentId);
                const parent = wikis.find(w => w.id == parentId);
                parentId = parent ? parent.parent_id : null;
            }
        }
    }
    
    const tree = buildWikiTree(wikis);
    const treeHTML = tree.map(node => renderWikiTreeNode(node, activeWikiPageId)).join('');
    
    const activeWiki = wikis.find(w => w.id == activeWikiPageId);
    
    container.innerHTML = `
        <div class="wiki-container">
            <div class="wiki-sidebar">
                <button class="btn-secondary" style="width: 100%; justify-content: center; margin-bottom: 16px;" onclick="showNewWikiModal()">
                    <i data-lucide="plus"></i> New Page
                </button>
                <div class="wiki-page-tree-container">
                    ${treeHTML || '<p style="color: var(--text-secondary); font-size: 0.9rem;">No pages yet.</p>'}
                </div>
            </div>
            <div class="wiki-content" id="wiki-render-area">
                ${activeWiki ? `
                    <div style="display: flex; justify-content: space-between; margin-bottom: 16px; align-items: center;">
                        <h2 style="margin:0">${escapeHTML(activeWiki.title)}</h2>
                        <button class="btn-secondary" onclick="window.editWikiModal(${activeWiki.id})"><i data-lucide="edit"></i> Edit</button>
                    </div>
                    ${renderMarkdown(activeWiki.content)}
                ` : '<p style="color: var(--text-secondary)">Select a page or create one to get started!</p>'}
            </div>
        </div>
    `;
    lucide.createIcons();
}

/**
 * Commit alterations in project info configurations (descriptions, names, custom parameters).
 */
window.saveProjectInfo = async () => {
    const project = projects.find(p => p.id == currentProjectId);
    const name = document.getElementById('project-name-edit').value;
    const description = document.getElementById('project-desc-edit').value;
    if (!name) return alert('Project name is required.');
    
    let customData = {};
    const template = templates.find(t => t.id == project.template_id);
    if (template) {
        let fields = [];
        try { fields = JSON.parse(template.fields); } catch(e) {}
        fields.forEach(f => {
            const el = document.getElementById(`cf-${f.name}`);
            if(el) customData[f.name] = el.value;
        });
    }
    
    await fetchAPI(`/projects/${currentProjectId}`, 'PUT', { name, description, custom_fields: JSON.stringify(customData) });
    await loadProjects();
    renderProjectView();
    alert('Project info saved!');
};

// --- Modal Utilities ---

/**
 * Inject HTML structures and reveal overlays.
 * 
 * @param {string} html - HTML structure template.
 */
function openModal(html) {
    modalContent.innerHTML = html;
    modalOverlay.classList.remove('hidden');
    lucide.createIcons();
}

/**
 * Terminate open overlays.
 */
window.closeModal = () => {
    modalOverlay.classList.add('hidden');
};

/**
 * Show the standard Project Creation Modal.
 */
window.showNewProjectModal = () => {
    openModal(`
        <div class="modal-header">
            <h3>Create Project</h3>
            <button class="icon-btn" onclick="closeModal()"><i data-lucide="x"></i></button>
        </div>
        <div class="modal-body">
            <div class="form-group">
                <label>Project Name</label>
                <input type="text" id="p-name" class="form-control" placeholder="e.g. Q3 Roadmap & Core Release" autocomplete="off">
                <span class="field-desc">A brief, clear title for your collaborative space.</span>
            </div>
            <div class="form-group">
                <label>Description</label>
                <textarea id="p-desc" class="form-control" placeholder="e.g. Setting up the database schemas, server migrations, and final client-facing components..."></textarea>
                <span class="field-desc">Define objectives, key stakeholder details, and repository scopes.</span>
            </div>
            <div class="form-group">
                <label style="display:inline-flex; align-items:center;">
                    Project Template
                    <span class="tooltip-container">
                        <i data-lucide="help-circle" class="help-icon" style="width:13px; height:13px;"></i>
                        <span class="tooltip-bubble">Choose an existing structure to inject specialized tracking fields automatically (e.g. Budget, Client, Due dates).</span>
                    </span>
                </label>
                <select id="p-template" class="form-control">
                    <option value="">None (Plain Kanban/Wiki)</option>
                    ${templates.map(t => `<option value="${t.id}">${escapeHTML(t.name)}</option>`).join('')}
                </select>
            </div>
        </div>
        <div class="modal-footer">
            <button class="btn-secondary" onclick="closeModal()">Cancel</button>
            <button class="btn-primary" onclick="submitNewProject()">Create Project</button>
        </div>
    `);
    document.getElementById('p-name').focus();
};

/**
 * Submit creation details for formulating a new project.
 */
window.submitNewProject = async () => {
    const name = document.getElementById('p-name').value;
    const desc = document.getElementById('p-desc').value;
    const templateId = document.getElementById('p-template').value;
    if (!name) return;
    
    await fetchAPI('/projects', 'POST', { name, description: desc, template_id: templateId ? parseInt(templateId) : null });
    closeModal();
    await loadProjects();
    if(currentView === 'dashboard') renderDashboard();
};

/**
 * Reveal new card task sheet overlays.
 */
window.showNewTaskModal = () => {
    openModal(`
        <div class="modal-header">
            <h3>Create Task</h3>
            <button class="icon-btn" onclick="closeModal()"><i data-lucide="x"></i></button>
        </div>
        <div class="modal-body">
            <div class="form-group">
                <label>Task Title</label>
                <input type="text" id="t-title" class="form-control" placeholder="e.g. Implement schema migration script" autocomplete="off">
                <span class="field-desc">State the task action, target feature, or outcome clearly.</span>
            </div>
            <div class="form-group">
                <label>Description</label>
                <textarea id="t-desc" class="form-control" placeholder="Context details, acceptance criteria, or code examples. (Markdown & slash commands enabled!)"></textarea>
                <span class="field-desc">Markdown is supported. Type "/" during editing to summon rapid inserts.</span>
            </div>
        </div>
        <div class="modal-footer">
            <button class="btn-secondary" onclick="closeModal()">Cancel</button>
            <button class="btn-primary" onclick="submitNewTask()">Create Task</button>
        </div>
    `);
    document.getElementById('t-title').focus();
};

/**
 * Commit new board tasks.
 */
window.submitNewTask = async () => {
    const title = document.getElementById('t-title').value;
    const desc = document.getElementById('t-desc').value;
    if (!title) return;
    
    await fetchAPI('/tasks', 'POST', { project_id: currentProjectId, title, description: desc, status: 'To Do' });
    closeModal();
    renderKanbanBoard();
};

/**
 * Show wiki creation overlays.
 */
window.showNewWikiModal = () => {
    openModal(`
        <div class="modal-header">
            <h3>New Wiki Page</h3>
            <button class="icon-btn" onclick="closeModal()"><i data-lucide="x"></i></button>
        </div>
        <div class="modal-body">
            <div class="form-group">
                <label>Page Title</label>
                <input type="text" id="w-title" class="form-control" autocomplete="off">
            </div>
            <div class="form-group">
                <label>Content (Markdown)</label>
                ${getSlashBannerHTML()}
                <textarea id="w-content" class="form-control" style="min-height:200px; font-family:monospace;"></textarea>
            </div>
        </div>
        <div class="modal-footer">
            <button class="btn-secondary" onclick="closeModal()">Cancel</button>
            <button class="btn-primary" onclick="submitNewWiki()">Save</button>
        </div>
    `);
    
    const textarea = document.getElementById('w-content');
    if (textarea) attachSlashCommands(textarea);
    
    document.getElementById('w-title').focus();
};

/**
 * Save new documentation wiki pages.
 */
window.submitNewWiki = async () => {
    const title = document.getElementById('w-title').value;
    const content = document.getElementById('w-content').value;
    if (!title) return;
    
    await fetchAPI('/wikis', 'POST', { project_id: currentProjectId, title, content });
    closeModal();
    renderWikiView();
};

// --- Autocomplete Global Search Engine ---

const searchInput = document.getElementById('global-search');
const searchResults = document.getElementById('search-results');

let searchTimeout;
searchInput.addEventListener('input', (e) => {
    clearTimeout(searchTimeout);
    searchTimeout = setTimeout(() => performSearch(e.target.value), 300);
});

/**
 * Submits query text to search indices matching all models.
 * 
 * @param {string} query - Keyword query phrase.
 */
async function performSearch(query) {
    if (!query) {
        searchResults.classList.remove('active');
        return;
    }
    
    const data = await fetchAPI(`/search?q=${encodeURIComponent(query)}`);
    if (data && data.results && data.results.length > 0) {
        searchResults.innerHTML = data.results.map(r => `
            <div class="search-result-item" onclick="handleSearchResultClick('${r.type}', ${r.project_id || r.id})">
                <span class="type-badge">${r.type}</span>
                <strong>${escapeHTML(r.title)}</strong>
                <div style="font-size: 0.8rem; color: var(--text-secondary); margin-top: 4px;">
                    ${escapeHTML(r.description || '').substring(0, 80)}...
                </div>
            </div>
        `).join('');
        searchResults.classList.add('active');
    } else {
        searchResults.innerHTML = '<div style="padding: 12px 16px; color: var(--text-secondary)">No results found.</div>';
        searchResults.classList.add('active');
    }
}

/**
 * Route searches when result cards are clicked.
 */
window.handleSearchResultClick = (type, projectId) => {
    searchResults.classList.remove('active');
    searchInput.value = '';
    
    if (type === 'project' || type === 'task') {
        window.location.hash = `project/${projectId}/kanban`;
    } else if (type === 'wiki') {
        window.location.hash = `project/${projectId}/wiki`;
    }
};

document.addEventListener('click', (e) => {
    if (!e.target.closest('.search-container')) {
        searchResults.classList.remove('active');
    }
});

// --- Template System Controls ---

/**
 * Open schema custom field template options.
 */
window.showSettingsModal = () => {
    openModal(`
        <div class="modal-header">
            <h3>Settings & Templates</h3>
            <button class="icon-btn" onclick="closeModal()"><i data-lucide="x"></i></button>
        </div>
        <div class="modal-body">
            <h4>Existing Templates</h4>
            <ul style="margin-bottom: 24px; padding-left: 20px; color: var(--text-secondary); line-height: 1.6;">
                ${templates.map(t => `<li>${escapeHTML(t.name)}</li>`).join('')}
                ${templates.length === 0 ? '<li>No custom templates found.</li>' : ''}
            </ul>
            
            <h4 style="border-top: 1px solid var(--border-color); padding-top: 16px; margin-bottom: 16px;">Create New Template</h4>
            <div class="form-group">
                <label>Template Name</label>
                <input type="text" id="tpl-name" class="form-control" placeholder="e.g. Software Development Project">
                <span class="field-desc">Give your template a name that other users will recognize.</span>
            </div>
            
            <div class="form-group">
                <div class="json-header">
                    <label style="display:inline-flex; align-items:center; margin:0;">
                        Fields Definition (JSON Array)
                        <span class="tooltip-container">
                            <i data-lucide="help-circle" class="help-icon" style="width:13px; height:13px;"></i>
                            <span class="tooltip-bubble">A strict JSON list specifying keys and type restrictions. Supports 'text', 'number', or 'date' formats only.</span>
                        </span>
                    </label>
                    <button class="json-copy-btn" onclick="copyExampleSchema()" title="Copy example schema to clipboard">
                        <i data-lucide="copy" style="width:12px; height:12px;"></i> Copy Example
                    </button>
                </div>
                <textarea id="tpl-fields" class="form-control" style="font-family:monospace; min-height: 120px;">[
  {"name": "Budget", "type": "number"},
  {"name": "Client", "type": "text"},
  {"name": "Due Date", "type": "date"}
]</textarea>
                <p style="font-size: 0.8rem; color: var(--text-secondary); margin-top: 6px;">
                    Define custom properties in a JSON array. Each element must contain <code>"name"</code> (string) and <code>"type"</code> (one of: <code>"text"</code>, <code>"number"</code>, <code>"date"</code>).
                </p>
            </div>
        </div>
        <div class="modal-footer" style="display: flex; justify-content: space-between; align-items: center; width: 100%;">
            <button class="btn-secondary" onclick="window.showTagManagerModal()" style="border-color: var(--accent-primary); color: var(--accent-primary);">
                <i data-lucide="tag"></i> Manage Tags
            </button>
            <div style="display: flex; gap: 12px;">
                <button class="btn-secondary" onclick="closeModal()">Close</button>
                <button class="btn-primary" onclick="submitNewTemplate()">Save Template</button>
            </div>
        </div>
    `);
};

/**
 * Validate and submit new custom project templates.
 */
window.submitNewTemplate = async () => {
    const name = document.getElementById('tpl-name').value;
    const fieldsRaw = document.getElementById('tpl-fields').value;
    if (!name) return;
    
    try {
        JSON.parse(fieldsRaw); // Validates basic format matches JSON specs
        await fetchAPI('/templates', 'POST', { name, fields: fieldsRaw });
        await loadTemplates();
        closeModal();
        alert('Template created successfully!');
    } catch(e) {
        alert('Invalid JSON in fields definition.');
    }
};

// --- Split-View Large Task Detail Modals ---

/**
 * Re-render and open deep-dive task dialog overlays carrying checklists, comments, and backlinks.
 * 
 * @param {number} id - Target task ID record database index.
 */
window.editTaskModal = async (id) => {
    const tasks = await fetchAPI(`/projects/${currentProjectId}/tasks`) || [];
    const task = tasks.find(t => t.id == id);
    if (!task) return;
    
    const comments = await fetchAPI(`/tasks/${id}/comments`) || [];
    const wikis = await fetchAPI(`/projects/${currentProjectId}/wikis`) || [];
    const users = await fetchAPI('/users') || [];
    
    // Reverse reference search finding all wikis linking back to this task ID
    const backlinks = wikis.filter(wiki => {
        const regex = new RegExp(`\\[\\[Task:\\s*${id}\\s*\\]\\]`, 'i');
        return regex.test(wiki.content || '');
    });
    
    let subtasksList = [];
    try {
        subtasksList = JSON.parse(task.subtasks || '[]');
    } catch(e) {}
    
    const priorities = ['Low', 'Medium', 'High', 'Critical'];
    const statuses = ['To Do', 'In Progress', 'Review', 'Done'];
    
    const modalHTML = `
        <div class="modal large">
            <div class="modal-header" style="padding: 16px 24px;">
                <input type="text" id="task-title-edit" class="form-control" style="font-size: 1.3rem; font-weight: bold; background: transparent; border: 1px dashed transparent; border-bottom: 1px dashed var(--border-color); padding: 4px; color: var(--text-primary); outline: none; width: 80%;" value="${escapeHTML(task.title)}" onblur="window.updateTaskField(${task.id}, 'title', this.value)">
                <button class="icon-btn" onclick="closeModal()"><i data-lucide="x"></i></button>
            </div>
            
            <div class="modal-body" style="padding: 24px; max-height: 75vh; overflow-y: auto;">
                <div class="task-detail-layout">
                    <!-- Left Panel -->
                    <div class="task-detail-left">
                        <!-- Description -->
                        <div>
                            <label style="display:block; color:var(--text-secondary); margin-bottom: 8px; font-size: 0.85rem; font-weight:600; text-transform:uppercase;">Description</label>
                            ${getSlashBannerHTML()}
                            <div id="task-desc-preview" class="markdown-body" style="min-height: 60px; padding: 10px; border: 1px solid var(--border-color); border-radius: var(--radius-md); background: rgba(0,0,0,0.15); cursor: pointer;" title="Double click to edit" ondblclick="window.enableDescEditing()">
                                ${renderMarkdown(task.description || 'Double click to add a description...')}
                            </div>
                            <textarea id="task-desc-input" class="form-control" style="display: none; min-height: 120px;" onblur="window.saveDescEditing(${task.id})">${escapeHTML(task.description || '')}</textarea>
                        </div>
                        
                        <!-- Checklist -->
                        <div>
                            <label style="display:block; color:var(--text-secondary); margin-bottom: 8px; font-size: 0.85rem; font-weight:600; text-transform:uppercase;">Subtasks Checklist</label>
                            <div id="subtasks-list-container"></div>
                            <div style="display: flex; gap: 8px; margin-top: 12px;">
                                <input type="text" id="new-subtask-title" class="form-control" style="padding: 6px 12px; font-size: 0.85rem;" placeholder="Add a subtask..." onkeydown="if(event.key==='Enter') window.addSubtask(${task.id})">
                                <button class="btn-primary" onclick="window.addSubtask(${task.id})" style="padding: 6px 12px; font-size: 0.85rem;"><i data-lucide="plus"></i> Add</button>
                            </div>
                        </div>
                        
                        <!-- Comment Thread -->
                        <div class="comments-section">
                            <label style="display:block; color:var(--text-secondary); margin-bottom: 4px; font-size: 0.85rem; font-weight:600; text-transform:uppercase;">Activity & Comments</label>
                            <div id="comments-list-container" class="comments-list"></div>
                            <div class="comment-input-area">
                                <input type="text" id="new-comment-input" class="form-control" style="padding: 8px 12px; font-size: 0.85rem;" placeholder="Write a comment..." onkeydown="if(event.key==='Enter') window.postTaskComment(${task.id})">
                                <button class="btn-primary" onclick="window.postTaskComment(${task.id})" style="padding: 8px 16px; font-size: 0.85rem;">Comment</button>
                            </div>
                        </div>
                    </div>
                    
                    <!-- Right Panel -->
                    <div class="task-detail-right">
                        <div class="form-group">
                            <label style="font-size: 0.8rem; font-weight:600; text-transform:uppercase;">Status</label>
                            <select class="form-control" onchange="window.updateTaskField(${task.id}, 'status', this.value)">
                                ${statuses.map(s => `<option value="${s}" ${task.status === s ? 'selected' : ''}>${s}</option>`).join('')}
                            </select>
                        </div>
                        
                        <div class="form-group">
                            <label style="font-size: 0.8rem; font-weight:600; text-transform:uppercase;">Priority</label>
                            <select class="form-control" onchange="window.updateTaskField(${task.id}, 'priority', this.value)">
                                ${priorities.map(p => `<option value="${p}" ${task.priority === p ? 'selected' : ''}>${p}</option>`).join('')}
                            </select>
                        </div>
                        
                        <div class="form-group">
                            <label style="font-size: 0.8rem; font-weight:600; text-transform:uppercase;">Due Date</label>
                            <input type="date" class="form-control" value="${task.due_date || ''}" onchange="window.updateTaskField(${task.id}, 'due_date', this.value)">
                        </div>
                        
                        <div class="form-group">
                            <label style="font-size: 0.8rem; font-weight:600; text-transform:uppercase;">Assignee</label>
                            <select class="form-control" onchange="window.updateTaskField(${task.id}, 'assigned_to', this.value)">
                                <option value="">Unassigned</option>
                                ${users.map(u => `<option value="${u.id}" ${task.assigned_to == u.id ? 'selected' : ''}>${escapeHTML(u.username)} (${escapeHTML(u.email)})</option>`).join('')}
                            </select>
                        </div>
                        
                        <div class="form-group">
                            <label style="font-size: 0.8rem; font-weight:600; text-transform:uppercase; margin-bottom: 8px; display: block;">Tags</label>
                            <div style="display: flex; flex-direction: column; gap: 6px; max-height: 120px; overflow-y: auto; padding: 6px; border: 1px solid var(--border-color); border-radius: var(--radius-md); background: rgba(0,0,0,0.1);">
                                ${globalTags.map(tag => {
                                    const isAssigned = (task.tags || []).some(t => t.id === tag.id);
                                    return `
                                        <label style="display: flex; align-items: center; gap: 8px; cursor: pointer; font-size: 0.85rem; margin:0;">
                                            <input type="checkbox" ${isAssigned ? 'checked' : ''} onchange="window.toggleTaskTagAssignment(${task.id}, ${tag.id}, this)">
                                            <span style="background:${tag.color}; width:10px; height:10px; border-radius:50%; display:inline-block;"></span>
                                            ${escapeHTML(tag.name)}
                                        </label>
                                    `;
                                }).join('')}
                            </div>
                        </div>
                        
                        <div class="form-group">
                            <label style="font-size: 0.8rem; font-weight:600; text-transform:uppercase; margin-bottom: 6px; display: block;">Backlinks</label>
                            <div id="backlinks-container">
                                ${backlinks.length > 0 
                                    ? backlinks.map(wiki => `
                                        <div style="margin-bottom: 6px;">
                                            <a href="#project/${currentProjectId}/wiki/${wiki.id}" onclick="closeModal()" class="wiki-task-badge" style="background: rgba(255,255,255,0.05); border-color: var(--border-color); color: var(--text-primary); text-decoration: none; width: 100%; display: inline-flex; justify-content: flex-start; box-shadow: none;">
                                                <i data-lucide="file-text" style="width: 12px; height: 12px; margin-right: 6px;"></i>
                                                ${escapeHTML(wiki.title)}
                                            </a>
                                        </div>
                                    `).join('')
                                    : '<p style="color: var(--text-secondary); font-size: 0.8rem;">No backlinks found.</p>'}
                            </div>
                        </div>
                        
                        <div style="margin-top: auto; border-top: 1px solid var(--border-color); padding-top: 16px;">
                            <button class="btn-secondary" onclick="window.deleteTaskDirect(${task.id})" style="color: var(--danger); border-color: rgba(239, 68, 68, 0.3); width: 100%; justify-content: center;">
                                <i data-lucide="trash-2"></i> Delete Task
                            </button>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    `;
    
    openModal(modalHTML);
    renderSubtasksChecklist(id, subtasksList);
    renderCommentsList(comments);
    
    const descTextarea = document.getElementById('task-desc-input');
    const commentInput = document.getElementById('new-comment-input');
    if (descTextarea) attachSlashCommands(descTextarea);
    if (commentInput) attachSlashCommands(commentInput);
    
    lucide.createIcons();
};

/**
 * Render list checklist subtasks into container grids.
 * 
 * @param {number} taskId - Task parent index.
 * @param {Array<Object>} subtasksList - Checklist data array items.
 */
function renderSubtasksChecklist(taskId, subtasksList) {
    const listContainer = document.getElementById('subtasks-list-container');
    if (!listContainer) return;
    
    listContainer.innerHTML = subtasksList.map((st, idx) => `
        <div class="subtask-item ${st.completed ? 'completed' : ''}">
            <input type="checkbox" ${st.completed ? 'checked' : ''} onchange="window.toggleSubtask(${taskId}, ${idx})">
            <span style="flex:1;">${escapeHTML(st.title)}</span>
            <button class="icon-btn" onclick="window.deleteSubtask(${taskId}, ${idx})" style="color:var(--danger);"><i data-lucide="trash-2" style="width:14px; height:14px;"></i></button>
        </div>
    `).join('');
    lucide.createIcons();
}

/**
 * Toggle check progress of a checklist item.
 */
window.toggleSubtask = async (taskId, index) => {
    const tasks = await fetchAPI(`/projects/${currentProjectId}/tasks`) || [];
    const task = tasks.find(t => t.id == taskId);
    if (!task) return;
    
    let subtasksList = [];
    try { subtasksList = JSON.parse(task.subtasks || '[]'); } catch(e) {}
    
    if (subtasksList[index]) {
        subtasksList[index].completed = !subtasksList[index].completed;
        await fetchAPI(`/tasks/${taskId}`, 'PUT', { subtasks: JSON.stringify(subtasksList) });
        renderSubtasksChecklist(taskId, subtasksList);
        if (currentProjectTab === 'kanban') renderKanbanBoard();
    }
};

/**
 * Remove an item from checklist list.
 */
window.deleteSubtask = async (taskId, index) => {
    const tasks = await fetchAPI(`/projects/${currentProjectId}/tasks`) || [];
    const task = tasks.find(t => t.id == taskId);
    if (!task) return;
    
    let subtasksList = [];
    try { subtasksList = JSON.parse(task.subtasks || '[]'); } catch(e) {}
    
    subtasksList.splice(index, 1);
    await fetchAPI(`/tasks/${taskId}`, 'PUT', { subtasks: JSON.stringify(subtasksList) });
    renderSubtasksChecklist(taskId, subtasksList);
    if (currentProjectTab === 'kanban') renderKanbanBoard();
};

/**
 * Add a new checklist task record.
 */
window.addSubtask = async (taskId) => {
    const input = document.getElementById('new-subtask-title');
    if (!input || !input.value.trim()) return;
    
    const tasks = await fetchAPI(`/projects/${currentProjectId}/tasks`) || [];
    const task = tasks.find(t => t.id == taskId);
    if (!task) return;
    
    let subtasksList = [];
    try { subtasksList = JSON.parse(task.subtasks || '[]'); } catch(e) {}
    
    subtasksList.push({ title: input.value.trim(), completed: false });
    await fetchAPI(`/tasks/${taskId}`, 'PUT', { subtasks: JSON.stringify(subtasksList) });
    
    input.value = '';
    renderSubtasksChecklist(taskId, subtasksList);
    if (currentProjectTab === 'kanban') renderKanbanBoard();
};

/**
 * Perform task record key value mutations (titles, statuses, priorities, due dates).
 */
window.updateTaskField = async (taskId, field, value) => {
    const data = {};
    if (field === 'assigned_to') {
        data[field] = value ? parseInt(value) : null;
    } else {
        data[field] = value;
    }
    await fetchAPI(`/tasks/${taskId}`, 'PUT', data);
    if (currentProjectTab === 'kanban') renderKanbanBoard();
};

/**
 * Toggle task-to-tag relationships.
 */
window.toggleTaskTagAssignment = async (taskId, tagId, checkboxEl) => {
    if (checkboxEl.checked) {
        await fetchAPI(`/tasks/${taskId}/tags`, 'POST', { tag_id: tagId });
    } else {
        await fetchAPI(`/tasks/${taskId}/tags/${tagId}`, 'DELETE');
    }
    if (currentProjectTab === 'kanban') renderKanbanBoard();
};

/**
 * Post an activity comment feedback update onto card tasks.
 */
window.postTaskComment = async (taskId) => {
    const input = document.getElementById('new-comment-input');
    if (!input || !input.value.trim()) return;
    
    await fetchAPI(`/tasks/${taskId}/comments`, 'POST', { content: input.value.trim() });
    input.value = '';
    
    const comments = await fetchAPI(`/tasks/${taskId}/comments`) || [];
    renderCommentsList(comments);
};

/**
 * Re-render complete comment list elements.
 */
function renderCommentsList(comments) {
    const container = document.getElementById('comments-list-container');
    if (!container) return;
    
    container.innerHTML = comments.map(c => {
        let dateStr = c.created_at;
        try {
            const date = new Date(c.created_at + 'Z');
            dateStr = date.toLocaleString();
        } catch(e) {}
        return `
            <div class="comment-card" style="margin-bottom: 8px;">
                <div class="comment-header" style="display: flex; justify-content: space-between; font-size: 0.75rem; color: var(--text-secondary); margin-bottom: 4px;">
                    <span>User</span>
                    <span>${escapeHTML(dateStr)}</span>
                </div>
                <div class="comment-body" style="font-size: 0.85rem; color: var(--text-primary);">${escapeHTML(c.content)}</div>
            </div>
        `;
    }).join('');
    container.scrollTop = container.scrollHeight;
}

/**
 * Terminate a task entirely, cleaning cascading database configurations.
 */
window.deleteTaskDirect = async (taskId) => {
    if (confirm('Are you sure you want to delete this task? This will remove all associated comments and tag assignments.')) {
        await fetchAPI(`/tasks/${taskId}`, 'DELETE');
        closeModal();
        if (currentProjectTab === 'kanban') renderKanbanBoard();
    }
};

/**
 * Transition description nodes from markdown preview blocks into interactive textarea forms.
 */
window.enableDescEditing = () => {
    const preview = document.getElementById('task-desc-preview');
    const input = document.getElementById('task-desc-input');
    if (!preview || !input) return;
    preview.style.display = 'none';
    input.style.display = 'block';
    input.focus();
};

/**
 * Save description modifications and transition element structures back to markdown previews.
 */
window.saveDescEditing = async (taskId) => {
    const preview = document.getElementById('task-desc-preview');
    const input = document.getElementById('task-desc-input');
    if (!preview || !input) return;
    
    const newVal = input.value;
    await fetchAPI(`/tasks/${taskId}`, 'PUT', { description: newVal });
    
    preview.innerHTML = renderMarkdown(newVal);
    preview.style.display = 'block';
    input.style.display = 'none';
    lucide.createIcons();
    
    if (currentProjectTab === 'kanban') renderKanbanBoard();
};

/**
 * Open edit overlays targeting designated wiki indices.
 */
window.editWikiModal = async (wikiId) => {
    const wikis = await fetchAPI(`/projects/${currentProjectId}/wikis`) || [];
    const wiki = wikis.find(w => w.id == wikiId);
    if (!wiki) return;
    
    openModal(`
        <div class="modal-header">
            <h3>Edit Wiki Page</h3>
            <button class="icon-btn" onclick="closeModal()"><i data-lucide="x"></i></button>
        </div>
        <div class="modal-body">
            <div class="form-group">
                <label>Page Title</label>
                <input type="text" id="w-edit-title" class="form-control" value="${escapeHTML(wiki.title)}" autocomplete="off">
            </div>
            <div class="form-group" style="position: relative;">
                <label>Content (Markdown)</label>
                ${getSlashBannerHTML()}
                <textarea id="w-edit-content" class="form-control" style="min-height:300px; font-family:monospace;">${escapeHTML(wiki.content || '')}</textarea>
            </div>
        </div>
        <div class="modal-footer">
            <button class="btn-secondary" onclick="closeModal()">Cancel</button>
            <button class="btn-primary" onclick="submitEditWiki(${wiki.id})">Save Changes</button>
        </div>
    `);
    
    const textarea = document.getElementById('w-edit-content');
    if (textarea) {
        attachSlashCommands(textarea);
    }
};

/**
 * Commit alterations targeting designated wiki database page indexes.
 */
window.submitEditWiki = async (wikiId) => {
    const title = document.getElementById('w-edit-title').value;
    const content = document.getElementById('w-edit-content').value;
    if (!title) return;
    
    await fetchAPI(`/wikis/${wikiId}`, 'PUT', { title, content });
    closeModal();
    renderWikiView();
};

// --- Slash-Commands Autocomplete Popover Dropdowns ---

const slashCommands = [
    { id: 'h1', label: 'Heading 1', icon: 'heading-1', text: '# ' },
    { id: 'h2', label: 'Heading 2', icon: 'heading-2', text: '## ' },
    { id: 'bullet', label: 'Bullet List', icon: 'list', text: '- ' },
    { id: 'check', label: 'Checklist Item', icon: 'square', text: '- [ ] ' },
    { id: 'task', label: 'Mention Task', icon: 'link', text: '[[Task:' }
];

/**
 * Calculates absolute text coordinates to position autocomplete selectors beneath textareas.
 * 
 * @param {HTMLTextAreaElement} textarea - Target text area editor index.
 * @param {HTMLDivElement} dropdown - Dropdown panel container.
 */
function positionDropdown(textarea, dropdown) {
    const rect = textarea.getBoundingClientRect();
    dropdown.style.position = 'fixed';
    dropdown.style.left = `${rect.left}px`;
    dropdown.style.top = `${rect.bottom}px`;
    dropdown.style.zIndex = '9999';
}

/**
 * Attach relational key listener sequences supporting slash autocomplete triggers inside editors.
 * 
 * @param {HTMLTextAreaElement} textarea - Target textarea node to capture triggers.
 */
function attachSlashCommands(textarea) {
    let dropdown = null;
    let selectedIndex = 0;
    let currentMode = 'commands'; // Mode indices: 'commands' or 'tasks' search
    let projectTasks = [];

    function closeDropdown() {
        if (dropdown) {
            dropdown.remove();
            dropdown = null;
        }
    }

    function getActiveItems() {
        if (currentMode === 'tasks') {
            return projectTasks.map(t => ({
                id: `task-${t.id}`,
                label: `Task: ${t.title}`,
                icon: 'check-square',
                action: () => insertText(`[[Task:${t.id}]] `)
            }));
        } else {
            return slashCommands.map(cmd => ({
                id: cmd.id,
                label: cmd.label,
                icon: cmd.icon,
                action: () => {
                    if (cmd.id === 'task') {
                        loadTasksMode();
                    } else {
                        insertText(cmd.text);
                    }
                }
            }));
        }
    }

    async function loadTasksMode() {
        projectTasks = await fetchAPI(`/projects/${currentProjectId}/tasks`) || [];
        currentMode = 'tasks';
        selectedIndex = 0;
        renderDropdownContent();
    }

    function insertText(text) {
        const start = textarea.selectionStart;
        const end = textarea.selectionEnd;
        const val = textarea.value;
        const slashIndex = val.lastIndexOf('/', start - 1);
        
        if (slashIndex !== -1) {
            textarea.value = val.substring(0, slashIndex) + text + val.substring(end);
            textarea.selectionStart = textarea.selectionEnd = slashIndex + text.length;
        } else {
            textarea.value = val.substring(0, start) + text + val.substring(end);
            textarea.selectionStart = textarea.selectionEnd = start + text.length;
        }
        
        textarea.focus();
        closeDropdown();
        textarea.dispatchEvent(new Event('input'));
    }

    function renderDropdownContent() {
        if (!dropdown) return;
        const items = getActiveItems();
        
        dropdown.innerHTML = items.map((item, idx) => `
            <div class="slash-item ${idx === selectedIndex ? 'active' : ''}" data-index="${idx}">
                <i data-lucide="${item.icon}"></i>
                <span>${escapeHTML(item.label)}</span>
            </div>
        `).join('');
        
        const activeEl = dropdown.querySelector('.slash-item.active');
        if (activeEl) {
            activeEl.scrollIntoView({ block: 'nearest' });
        }
        
        dropdown.querySelectorAll('.slash-item').forEach(el => {
            el.addEventListener('click', (e) => {
                const idx = parseInt(el.getAttribute('data-index'));
                items[idx].action();
            });
        });
        
        lucide.createIcons({
            attrs: {
                style: 'width: 14px; height: 14px; color: var(--accent-primary);'
            },
            name: 'lucide',
            scope: dropdown
        });
    }

    textarea.addEventListener('keydown', (e) => {
        if (!dropdown) return;

        const items = getActiveItems();
        
        if (e.key === 'ArrowDown') {
            e.preventDefault();
            selectedIndex = (selectedIndex + 1) % items.length;
            renderDropdownContent();
        } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            selectedIndex = (selectedIndex - 1 + items.length) % items.length;
            renderDropdownContent();
        } else if (e.key === 'Enter') {
            e.preventDefault();
            if (items[selectedIndex]) {
                items[selectedIndex].action();
            }
        } else if (e.key === 'Escape') {
            e.preventDefault();
            closeDropdown();
        }
    });

    textarea.addEventListener('keyup', (e) => {
        const val = textarea.value;
        const start = textarea.selectionStart;
        const textBeforeCursor = val.substring(0, start);
        const endsWithSlash = textBeforeCursor.endsWith('/');
        
        if (endsWithSlash && !dropdown) {
            currentMode = 'commands';
            selectedIndex = 0;
            
            dropdown = document.createElement('div');
            dropdown.className = 'slash-dropdown';
            document.body.appendChild(dropdown);
            
            positionDropdown(textarea, dropdown);
            renderDropdownContent();
            
            window.addEventListener('scroll', () => {
                if (dropdown) positionDropdown(textarea, dropdown);
            }, { passive: true });
        } else if (!endsWithSlash && dropdown && currentMode === 'commands') {
            closeDropdown();
        }
    });

    document.addEventListener('click', (e) => {
        if (dropdown && !dropdown.contains(e.target) && e.target !== textarea) {
            closeDropdown();
        }
    });
}

// --- Onboarding & Helper Utilities ---

/**
 * Compiles HTML templates for pro-tip onboarding banners highlighting editor options.
 * 
 * @returns {string} Compiled HTML structures.
 */
function getSlashBannerHTML() {
    if (localStorage.getItem('slash_banner_dismissed') === 'true') return '';
    return `
        <div class="slash-banner" id="slash-banner-el">
            <div class="slash-banner-content">
                <i data-lucide="sparkles" style="width: 16px; height: 16px;"></i>
                <span><strong>Pro-Tip:</strong> Type <code>/</code> inside the editor below to trigger the rapid formatter (headings, checklists) or mention relational tasks!</span>
            </div>
            <button class="slash-banner-close" onclick="dismissSlashBanner()" title="Dismiss onboarding prompt">
                <i data-lucide="x" style="width: 14px; height: 14px;"></i>
            </button>
        </div>
    `;
}

/**
 * Register dismiss events clearing active onboarding banners across views.
 */
window.dismissSlashBanner = () => {
    localStorage.setItem('slash_banner_dismissed', 'true');
    document.querySelectorAll('.slash-banner').forEach(el => el.remove());
};

/**
 * Formulate sample JSON models matching project templates schemas.
 */
window.copyExampleSchema = () => {
    const sample = [
        { "name": "Sprint Cycle", "type": "number" },
        { "name": "QA Lead", "type": "text" },
        { "name": "Launch Date", "type": "date" }
    ];
    
    const textarea = document.getElementById('tpl-fields');
    if (textarea) {
        textarea.value = JSON.stringify(sample, null, 2);
        textarea.select();
        try {
            document.execCommand('copy');
            alert('Example schema successfully copied and loaded into the editor!');
        } catch (e) {
            alert('Schema loaded into editor. Copy-paste manual backup ready!');
        }
    }
};

/**
 * Escapes characters carrying safety issues inside input text parameters to neutral strings.
 * 
 * @param {string} str - Raw text string input.
 * @returns {string} Clean parsed text.
 */
function escapeHTML(str) {
    if (!str) return '';
    return str.replace(/[&<>'"]/g, 
        tag => ({
            '&': '&amp;',
            '<': '&lt;',
            '>': '&gt;',
            "'": '&#39;',
            '"': '&quot;'
        }[tag] || tag)
    );
}

// --- Custom Tag Manager ---

window.closeTagModal = () => {
    const tagModalOverlay = document.getElementById('tag-modal-overlay');
    if (tagModalOverlay) tagModalOverlay.classList.add('hidden');
};

window.showTagManagerModal = async () => {
    // Make sure we have fresh tags
    globalTags = await fetchAPI('/tags') || [];

    const container = document.getElementById('tag-modal-content');
    if (!container) return;

    container.innerHTML = `
        <div class="modal-header">
            <h3>Custom Tag Manager</h3>
            <button class="icon-btn" onclick="window.closeTagModal()"><i data-lucide="x"></i></button>
        </div>
        <div class="modal-body tag-manager-layout">
            <div class="task-detail-layout" style="margin-top: 0; display: grid; grid-template-columns: 1.2fr 1fr; gap: 24px;">
                <!-- Left Column: HSL Custom Tag Creation -->
                <div class="task-detail-left" style="gap: 16px; border-right: 1px solid var(--border-color); padding-right: 24px;">
                    <h4 style="margin: 0; font-size: 1.1rem; color: var(--accent-primary);">Create Custom Tag</h4>
                    
                    <div class="form-group" style="margin-bottom: 8px; width: 100%;">
                        <label>Tag Name</label>
                        <input type="text" id="new-tag-name" class="form-control" placeholder="e.g. Frontend" oninput="window.updateHSLPreview()" maxlength="25">
                    </div>

                    <div class="hsl-picker-container" style="width: 100%;">
                        <div class="hsl-slider-group" style="margin-bottom: 12px;">
                            <div class="hsl-slider-label">
                                <span>Hue</span>
                                <strong id="val-hue">200°</strong>
                            </div>
                            <input type="range" id="tag-hue" min="0" max="360" value="200" class="hsl-slider" oninput="window.updateHSLPreview()">
                        </div>

                        <div class="hsl-slider-group" style="margin-bottom: 12px;">
                            <div class="hsl-slider-label">
                                <span>Saturation</span>
                                <strong id="val-saturation">80%</strong>
                            </div>
                            <input type="range" id="tag-saturation" min="0" max="100" value="80" class="hsl-slider" oninput="window.updateHSLPreview()">
                        </div>

                        <div class="hsl-slider-group">
                            <div class="hsl-slider-label">
                                <span>Lightness</span>
                                <strong id="val-lightness">50%</strong>
                            </div>
                            <input type="range" id="tag-lightness" min="0" max="100" value="50" class="hsl-slider" oninput="window.updateHSLPreview()">
                        </div>
                    </div>

                    <div style="display: flex; flex-direction: column; align-items: center; gap: 8px; margin-top: 8px; width: 100%;">
                        <label style="color: var(--text-secondary); font-size: 0.85rem; font-weight:600; text-transform:uppercase; align-self: flex-start;">Real-time Tag Preview</label>
                        <div style="background: rgba(15,23,42,0.4); border: 1px solid var(--border-color); border-radius: var(--radius-md); padding: 20px; width: 100%; display: flex; justify-content: center; align-items: center;">
                            <span id="tag-preview-pill" class="tag-pill" style="background: hsl(200, 80%, 50%); font-size: 0.85rem; padding: 4px 12px; border-radius: 12px; font-weight: 600; color: #fff; text-shadow: 0 1px 2px rgba(0,0,0,0.3);">
                                Preview
                            </span>
                        </div>
                    </div>

                    <button class="btn-primary" onclick="window.createCustomTag()" style="width: 100%; justify-content: center; margin-top: 8px;">
                        <i data-lucide="plus-circle"></i> Create Tag
                    </button>
                </div>

                <!-- Right Column: Tag Registry list -->
                <div class="task-detail-right" style="gap: 16px; border: none; padding: 0;">
                    <h4 style="margin: 0; font-size: 1.1rem; color: var(--accent-primary);">Existing System Tags</h4>
                    <p style="font-size: 0.8rem; color: var(--text-secondary); margin: 0; line-height: 1.4;">Default system tags are permanent. Custom tags can be safely deleted.</p>
                    <div id="tag-manager-list" class="tag-list-container">
                        <!-- Tag items list rendered dynamically -->
                    </div>
                </div>
            </div>
        </div>
        <div class="modal-footer">
            <button class="btn-secondary" onclick="window.closeTagModal()">Close Manager</button>
        </div>
    `;

    // Populate existing tags list
    window.renderTagManagerList();

    // Show overlay
    const tagModalOverlay = document.getElementById('tag-modal-overlay');
    if (tagModalOverlay) tagModalOverlay.classList.remove('hidden');

    // Run initial HSL updates
    window.updateHSLPreview();

    lucide.createIcons();
};

window.updateHSLPreview = () => {
    const nameInput = document.getElementById('new-tag-name');
    const hueSlider = document.getElementById('tag-hue');
    const satSlider = document.getElementById('tag-saturation');
    const lightSlider = document.getElementById('tag-lightness');
    const previewPill = document.getElementById('tag-preview-pill');

    if (!hueSlider || !satSlider || !lightSlider || !previewPill) return;

    const h = hueSlider.value;
    const s = satSlider.value;
    const l = lightSlider.value;

    // Update value displays
    const valHue = document.getElementById('val-hue');
    const valSat = document.getElementById('val-saturation');
    const valLight = document.getElementById('val-lightness');
    
    if (valHue) valHue.textContent = `${h}°`;
    if (valSat) valSat.textContent = `${s}%`;
    if (valLight) valLight.textContent = `${l}%`;

    // Set pill color and text
    const hslString = `hsl(${h}, ${s}%, ${l}%)`;
    previewPill.style.background = hslString;
    previewPill.textContent = (nameInput && nameInput.value.trim()) ? nameInput.value.trim() : 'Preview';

    // Premium styling: dynamically update saturation slider background showing saturation ramp at current hue/lightness
    satSlider.style.background = `linear-gradient(to right, hsl(${h}, 0%, ${l}%), hsl(${h}, 100%, ${l}%))`;
    // Premium styling: dynamically update lightness slider background showing lightness ramp at current hue/saturation
    lightSlider.style.background = `linear-gradient(to right, #000, hsl(${h}, ${s}%, 50%), #fff)`;
};

window.renderTagManagerList = () => {
    const listContainer = document.getElementById('tag-manager-list');
    if (!listContainer) return;

    // Hardcoded initial default tags
    const defaultTagNames = ["Feature", "Bug", "Docs", "Design", "High Priority", "Blocked"];

    listContainer.innerHTML = globalTags.map(tag => {
        const isDefault = defaultTagNames.includes(tag.name);
        return `
            <div class="tag-item" style="display: flex; align-items: center; justify-content: space-between; padding: 8px 12px; margin-bottom: 4px;">
                <div style="display: flex; align-items: center; gap: 10px;">
                    <span class="tag-pill" style="background: ${tag.color}; font-size: 0.75rem; padding: 2px 8px; border-radius: 12px; color: #fff; font-weight: 600;">
                        ${escapeHTML(tag.name)}
                    </span>
                    <span style="font-size: 0.7rem; color: var(--text-secondary); font-family: monospace;">
                        ${escapeHTML(tag.color)}
                    </span>
                </div>
                ${isDefault 
                    ? `<span style="font-size: 0.7rem; color: var(--text-secondary); font-style: italic; padding: 2px 6px; background: rgba(255,255,255,0.03); border-radius: 4px;">System</span>`
                    : `<button class="icon-btn" onclick="window.deleteCustomTag(${tag.id})" style="color: var(--danger); padding: 4px;" title="Delete Custom Tag">
                           <i data-lucide="trash-2" style="width: 14px; height: 14px;"></i>
                       </button>`
                }
            </div>
        `;
    }).join('');
    lucide.createIcons();
};

window.createCustomTag = async () => {
    const nameInput = document.getElementById('new-tag-name');
    const hueSlider = document.getElementById('tag-hue');
    const satSlider = document.getElementById('tag-saturation');
    const lightSlider = document.getElementById('tag-lightness');

    if (!nameInput || !hueSlider || !satSlider || !lightSlider) return;

    const name = nameInput.value.trim();
    if (!name) {
        alert('Please enter a valid tag name.');
        return;
    }

    const h = hueSlider.value;
    const s = satSlider.value;
    const l = lightSlider.value;
    const color = `hsl(${h}, ${s}%, ${l}%)`;

    // Call API
    const res = await fetchAPI('/tags', 'POST', { name, color });
    if (res && res.id) {
        nameInput.value = '';
        hueSlider.value = 200;
        satSlider.value = 80;
        lightSlider.value = 50;

        // Reload tags
        globalTags = await fetchAPI('/tags') || [];
        
        // Re-render tag manager list and preview
        window.renderTagManagerList();
        window.updateHSLPreview();

        // Refresh main views
        if (currentView === 'project' && currentProjectTab === 'kanban') {
            renderKanbanBoard();
        }
    } else {
        alert('Failed to create tag.');
    }
};

window.deleteCustomTag = async (tagId) => {
    if (confirm('Are you sure you want to delete this custom tag? It will be removed from all tasks.')) {
        const res = await fetchAPI(`/tags/${tagId}`, 'DELETE');
        if (res && res.message) {
            // Reload tags
            globalTags = await fetchAPI('/tags') || [];

            // Re-render tag manager list
            window.renderTagManagerList();

            // Refresh main views
            if (currentView === 'project' && currentProjectTab === 'kanban') {
                renderKanbanBoard();
            }
        } else {
            alert('Failed to delete tag.');
        }
    }
};

// Attach starting event listener sequence
document.addEventListener('DOMContentLoaded', init);
