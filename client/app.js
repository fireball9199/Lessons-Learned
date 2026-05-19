const API_URL = 'http://localhost:8003/api';

// State
let projects = [];
let templates = [];
let currentView = 'dashboard'; // 'dashboard', 'project'
let currentProjectId = null;
let currentProjectTab = 'kanban'; // 'kanban', 'wiki'
let infoMinimized = false;
let globalTags = [];
let activeTagFilter = null;
const expandedWikiPages = new Set();
let activeWikiPageId = null;
let currentProjectTasks = [];
let currentUser = null;
let authMode = 'login'; // 'login' or 'register'

// DOM Elements
const projectListEl = document.getElementById('project-list');
const viewContainerEl = document.getElementById('view-container');
const btnNewProject = document.getElementById('btn-new-project');
const modalOverlay = document.getElementById('modal-overlay');
const modalContent = document.getElementById('modal-content');

// --- API Methods ---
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

// --- Authentication State Machine ---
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
        
        // Fill topbar/sidebar profile tags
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

window.switchAuthMode = (mode) => {
    authMode = mode;
    renderGlassmorphicAuthOverlay();
};

window.handleUserLogin = async () => {
    const username = document.getElementById('auth-username').value;
    const password = document.getElementById('auth-password').value;
    if (!username || !password) return;
    
    const res = await fetchAPI('/auth/login', 'POST', { username, password });
    if (res && res.username) {
        const authorized = await checkAuthState();
        if (authorized) {
            await resumeAppFetchesAndRouting();
        }
    } else {
        alert('Invalid username or password. Please try again.');
    }
};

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

window.handleUserLogout = async () => {
    if (confirm('Are you sure you want to sign out?')) {
        await fetchAPI('/auth/logout', 'POST');
        currentUser = null;
        window.location.hash = 'dashboard';
        await checkAuthState();
    }
};

async function resumeAppFetchesAndRouting() {
    await loadTemplates();
    await loadProjects();
    globalTags = await fetchAPI('/tags') || [];
    handleRoute();
}

// --- Initialization ---
async function init() {
    lucide.createIcons();
    
    // Check auth state
    const authorized = await checkAuthState();
    if (authorized) {
        await resumeAppFetchesAndRouting();
    }
    
    // Hash routing
    window.addEventListener('hashchange', handleRoute);

    // Global Listeners
    btnNewProject.addEventListener('click', showNewProjectModal);
    
    modalOverlay.addEventListener('click', (e) => {
        if (e.target === modalOverlay) closeModal();
    });
}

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

// --- Sidebar & Navigation ---
async function loadProjects() {
    projects = await fetchAPI('/projects') || [];
    renderSidebarProjects();
}

async function loadTemplates() {
    templates = await fetchAPI('/templates') || [];
}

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

function updateSidebarActiveState() {
    document.querySelectorAll('.sidebar-nav a').forEach(a => a.classList.remove('active'));
    if (currentView === 'dashboard') {
        document.getElementById('nav-dashboard')?.classList.add('active');
    } else if (currentView === 'project' && currentProjectId) {
        document.getElementById(`nav-proj-${currentProjectId}`)?.classList.add('active');
    }
}

// --- Views ---
function renderDashboard() {
    const columns = ['Planning', 'Active', 'Completed', 'Archived'];
    
    // --- UX UPGRADE: Empty-state Dashboard Welcome Card ---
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
                <div class="kanban-column" ondrop="dropProject(event, '${col}')" ondragover="allowDrop(event)">
                    <div class="kanban-column-header">
                        ${col} <span style="color: var(--text-secondary); font-size: 0.8em">${projects.filter(p => (p.status || 'Planning') === col).length}</span>
                    </div>
                    <div class="kanban-column-content">
                        ${projects.filter(p => (p.status || 'Planning') === col).map(p => `
                            <div class="task-card" draggable="true" ondragstart="dragProject(event, ${p.id})" onclick="window.location.hash='project/${p.id}/kanban'">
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

window.dragProject = (ev, id) => { ev.dataTransfer.setData("projectId", id); }
window.dropProject = async (ev, status) => {
    ev.preventDefault();
    const projectId = ev.dataTransfer.getData("projectId");
    if(projectId) {
        await fetchAPI(`/projects/${projectId}`, 'PUT', { status });
        await loadProjects();
        if(currentView === 'dashboard') renderDashboard();
    }
}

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
}

// --- Kanban ---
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

function parseTaskMentions(html) {
    return html.replace(/\[\[Task:(\d+)\]\]/g, (match, taskId) => {
        const task = currentProjectTasks.find(t => t.id == taskId);
        const title = task ? task.title : `Task #${taskId}`;
        return `<span class="wiki-task-badge" onclick="window.editTaskModal(${taskId})"><i data-lucide="check-square" style="width: 12px; height: 12px; margin-right: 4px; display: inline-block; vertical-align: middle;"></i>${escapeHTML(title)}</span>`;
    });
}

function renderMarkdown(content) {
    if(!content) return '';
    const rawHtml = marked.parse(content);
    const parsedHtml = parseTaskMentions(rawHtml);
    return `<div class="markdown-body">${parsedHtml}</div>`;
}

async function renderKanbanBoard() {
    const tasks = await fetchAPI(`/projects/${currentProjectId}/tasks`) || [];
    currentProjectTasks = tasks; // Update cache
    const container = document.getElementById('project-content-area');
    
    const columns = ['To Do', 'In Progress', 'Review', 'Done'];
    
    const columnDescriptions = {
        'To Do': 'Tasks that are drafted and ready to be started.',
        'In Progress': 'Active workloads currently being tackled.',
        'Review': 'Peer reviews, testing, or quality approvals.',
        'Done': 'Fully implemented and accepted milestones.'
    };

    // Filter tasks if activeTagFilter is set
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
                        
                        // Check subtasks progress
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
                        
                        // Tags
                        const tagPills = (t.tags || []).map(tag => `
                            <span class="tag-pill" style="background: ${tag.color};">
                                ${escapeHTML(tag.name)}
                            </span>
                        `).join('');
                        const tagsContainer = t.tags && t.tags.length > 0 ? `<div class="task-tags">${tagPills}</div>` : '';
                        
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
                            <div class="task-card priority-${priorityClass}" draggable="true" ondragstart="dragTask(event, ${t.id})" onclick="window.editTaskModal(${t.id})">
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
                    <div class="kanban-column" ondrop="dropTask(event, '${col}')" ondragover="allowDrop(event)">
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

window.toggleTagFilter = (tagId) => {
    if (activeTagFilter === tagId) {
        activeTagFilter = null;
    } else {
        activeTagFilter = tagId;
    }
    renderKanbanBoard();
}

window.allowDrop = (ev) => { ev.preventDefault(); }
window.dragTask = (ev, id) => { ev.dataTransfer.setData("taskId", id); }
window.dropTask = async (ev, status) => {
    ev.preventDefault();
    const taskId = ev.dataTransfer.getData("taskId");
    await fetchAPI(`/tasks/${taskId}`, 'PUT', { status });
    renderKanbanBoard();
}

// --- Wiki ---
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

window.handleWikiClick = (id) => {
    window.location.hash = `project/${currentProjectId}/wiki/${id}`;
}

window.toggleWikiNode = (event, id) => {
    event.stopPropagation();
    if (expandedWikiPages.has(id)) {
        expandedWikiPages.delete(id);
    } else {
        expandedWikiPages.add(id);
    }
    renderWikiView();
}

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
}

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
}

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
}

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
}

// --- Modals ---
function openModal(html) {
    modalContent.innerHTML = html;
    modalOverlay.classList.remove('hidden');
    lucide.createIcons();
}

window.closeModal = () => {
    modalOverlay.classList.add('hidden');
}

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
}

window.submitNewProject = async () => {
    const name = document.getElementById('p-name').value;
    const desc = document.getElementById('p-desc').value;
    const templateId = document.getElementById('p-template').value;
    if (!name) return;
    
    await fetchAPI('/projects', 'POST', { name, description: desc, template_id: templateId ? parseInt(templateId) : null });
    closeModal();
    await loadProjects();
    if(currentView === 'dashboard') renderDashboard();
}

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
}

window.submitNewTask = async () => {
    const title = document.getElementById('t-title').value;
    const desc = document.getElementById('t-desc').value;
    if (!title) return;
    
    await fetchAPI('/tasks', 'POST', { project_id: currentProjectId, title, description: desc, status: 'To Do' });
    closeModal();
    renderKanbanBoard();
}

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
}

window.submitNewWiki = async () => {
    const title = document.getElementById('w-title').value;
    const content = document.getElementById('w-content').value;
    if (!title) return;
    
    await fetchAPI('/wikis', 'POST', { project_id: currentProjectId, title, content });
    closeModal();
    renderWikiView();
}

// --- Search ---
const searchInput = document.getElementById('global-search');
const searchResults = document.getElementById('search-results');

let searchTimeout;
searchInput.addEventListener('input', (e) => {
    clearTimeout(searchTimeout);
    searchTimeout = setTimeout(() => performSearch(e.target.value), 300);
});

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

window.handleSearchResultClick = (type, projectId) => {
    searchResults.classList.remove('active');
    searchInput.value = '';
    
    if (type === 'project' || type === 'task') {
        window.location.hash = `project/${projectId}/kanban`;
    } else if (type === 'wiki') {
        window.location.hash = `project/${projectId}/wiki`;
    }
}

document.addEventListener('click', (e) => {
    if (!e.target.closest('.search-container')) {
        searchResults.classList.remove('active');
    }
});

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
        <div class="modal-footer">
            <button class="btn-secondary" onclick="closeModal()">Close</button>
            <button class="btn-primary" onclick="submitNewTemplate()">Save Template</button>
        </div>
    `);
}

window.submitNewTemplate = async () => {
    const name = document.getElementById('tpl-name').value;
    const fieldsRaw = document.getElementById('tpl-fields').value;
    if (!name) return;
    
    try {
        JSON.parse(fieldsRaw); // Validate JSON
        await fetchAPI('/templates', 'POST', { name, fields: fieldsRaw });
        await loadTemplates();
        closeModal();
        alert('Template created successfully!');
    } catch(e) {
        alert('Invalid JSON in fields definition.');
    }
}

// --- Split-view Large Task Modal & Helpers ---
window.editTaskModal = async (id) => {
    const tasks = await fetchAPI(`/projects/${currentProjectId}/tasks`) || [];
    const task = tasks.find(t => t.id == id);
    if (!task) return;
    
    const comments = await fetchAPI(`/tasks/${id}/comments`) || [];
    const wikis = await fetchAPI(`/projects/${currentProjectId}/wikis`) || [];
    const users = await fetchAPI('/users') || [];
    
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
                        
                        <!-- Subtasks -->
                        <div>
                            <label style="display:block; color:var(--text-secondary); margin-bottom: 8px; font-size: 0.85rem; font-weight:600; text-transform:uppercase;">Subtasks Checklist</label>
                            <div id="subtasks-list-container"></div>
                            <div style="display: flex; gap: 8px; margin-top: 12px;">
                                <input type="text" id="new-subtask-title" class="form-control" style="padding: 6px 12px; font-size: 0.85rem;" placeholder="Add a subtask..." onkeydown="if(event.key==='Enter') window.addSubtask(${task.id})">
                                <button class="btn-primary" onclick="window.addSubtask(${task.id})" style="padding: 6px 12px; font-size: 0.85rem;"><i data-lucide="plus"></i> Add</button>
                            </div>
                        </div>
                        
                        <!-- Comments -->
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
}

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
}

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
}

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
}

window.updateTaskField = async (taskId, field, value) => {
    const data = {};
    if (field === 'assigned_to') {
        data[field] = value ? parseInt(value) : null;
    } else {
        data[field] = value;
    }
    await fetchAPI(`/tasks/${taskId}`, 'PUT', data);
    if (currentProjectTab === 'kanban') renderKanbanBoard();
}

window.toggleTaskTagAssignment = async (taskId, tagId, checkboxEl) => {
    if (checkboxEl.checked) {
        await fetchAPI(`/tasks/${taskId}/tags`, 'POST', { tag_id: tagId });
    } else {
        await fetchAPI(`/tasks/${taskId}/tags/${tagId}`, 'DELETE');
    }
    if (currentProjectTab === 'kanban') renderKanbanBoard();
}

window.postTaskComment = async (taskId) => {
    const input = document.getElementById('new-comment-input');
    if (!input || !input.value.trim()) return;
    
    await fetchAPI(`/tasks/${taskId}/comments`, 'POST', { content: input.value.trim() });
    input.value = '';
    
    const comments = await fetchAPI(`/tasks/${taskId}/comments`) || [];
    renderCommentsList(comments);
}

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

window.deleteTaskDirect = async (taskId) => {
    if (confirm('Are you sure you want to delete this task? This will remove all associated comments and tag assignments.')) {
        await fetchAPI(`/tasks/${taskId}`, 'DELETE');
        closeModal();
        if (currentProjectTab === 'kanban') renderKanbanBoard();
    }
}

window.enableDescEditing = () => {
    const preview = document.getElementById('task-desc-preview');
    const input = document.getElementById('task-desc-input');
    if (!preview || !input) return;
    preview.style.display = 'none';
    input.style.display = 'block';
    input.focus();
}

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
}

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
}

window.submitEditWiki = async (wikiId) => {
    const title = document.getElementById('w-edit-title').value;
    const content = document.getElementById('w-edit-content').value;
    if (!title) return;
    
    await fetchAPI(`/wikis/${wikiId}`, 'PUT', { title, content });
    closeModal();
    renderWikiView();
}

// --- Slash Commands popover dropdown autocomplete helper ---
const slashCommands = [
    { id: 'h1', label: 'Heading 1', icon: 'heading-1', text: '# ' },
    { id: 'h2', label: 'Heading 2', icon: 'heading-2', text: '## ' },
    { id: 'bullet', label: 'Bullet List', icon: 'list', text: '- ' },
    { id: 'check', label: 'Checklist Item', icon: 'square', text: '- [ ] ' },
    { id: 'task', label: 'Mention Task', icon: 'link', text: '[[Task:' }
];

function positionDropdown(textarea, dropdown) {
    const rect = textarea.getBoundingClientRect();
    dropdown.style.position = 'fixed';
    dropdown.style.left = `${rect.left}px`;
    dropdown.style.top = `${rect.bottom}px`;
    dropdown.style.zIndex = '9999';
}

function attachSlashCommands(textarea) {
    let dropdown = null;
    let selectedIndex = 0;
    let currentMode = 'commands'; 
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

// --- Onboarding & Utility Handlers ---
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

window.dismissSlashBanner = () => {
    localStorage.setItem('slash_banner_dismissed', 'true');
    document.querySelectorAll('.slash-banner').forEach(el => el.remove());
}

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
}

// Utils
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

// Start
document.addEventListener('DOMContentLoaded', init);
