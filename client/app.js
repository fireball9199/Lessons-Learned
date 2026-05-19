const API_URL = 'http://localhost:8003/api';

// State
let projects = [];
let templates = [];
let currentView = 'dashboard'; // 'dashboard', 'project'
let currentProjectId = null;
let currentProjectTab = 'kanban'; // 'kanban', 'wiki'
let infoMinimized = false;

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

// --- Initialization ---
async function init() {
    lucide.createIcons();
    await loadTemplates();
    await loadProjects();
    
    // Hash routing
    window.addEventListener('hashchange', handleRoute);
    handleRoute();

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
                <h3 style="margin: 0; font-size: 1.1rem;">Project Info ${template ? `<span style="font-size:0.8rem; color:var(--text-secondary); font-weight:normal; margin-left: 8px;">(Template: ${escapeHTML(template.name)})</span>` : ''}</h3>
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
                            if (f.type === 'date') {
                                inputHtml = `<input type="date" id="cf-${escapeHTML(f.name)}" class="form-control" value="${escapeHTML(val)}">`;
                            } else if (f.type === 'number') {
                                inputHtml = `<input type="number" id="cf-${escapeHTML(f.name)}" class="form-control" value="${escapeHTML(val)}">`;
                            } else {
                                inputHtml = `<input type="text" id="cf-${escapeHTML(f.name)}" class="form-control" value="${escapeHTML(val)}">`;
                            }
                            return `
                                <div class="form-group" style="margin-bottom:0;">
                                    <label>${escapeHTML(f.name)}</label>
                                    ${inputHtml}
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
async function renderKanbanBoard() {
    const tasks = await fetchAPI(`/projects/${currentProjectId}/tasks`) || [];
    const container = document.getElementById('project-content-area');
    
    const columns = ['To Do', 'In Progress', 'Review', 'Done'];
    
    container.innerHTML = `
        <div style="margin-bottom: 16px;">
            <button class="btn-primary" onclick="showNewTaskModal()">
                <i data-lucide="plus"></i> Add Task
            </button>
        </div>
        <div class="kanban-board">
            ${columns.map(col => `
                <div class="kanban-column" ondrop="dropTask(event, '${col}')" ondragover="allowDrop(event)">
                    <div class="kanban-column-header">
                        ${col} <span style="color: var(--text-secondary); font-size: 0.8em">${tasks.filter(t => t.status === col).length}</span>
                    </div>
                    <div class="kanban-column-content">
                        ${tasks.filter(t => t.status === col).map(t => `
                            <div class="task-card" draggable="true" ondragstart="dragTask(event, ${t.id})" onclick="editTaskModal(${t.id})">
                                <h4>${escapeHTML(t.title)}</h4>
                                <p>${escapeHTML(t.description || '')}</p>
                            </div>
                        `).join('')}
                    </div>
                </div>
            `).join('')}
        </div>
    `;
    lucide.createIcons();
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
async function renderWikiView() {
    const wikis = await fetchAPI(`/projects/${currentProjectId}/wikis`) || [];
    const container = document.getElementById('project-content-area');
    
    container.innerHTML = `
        <div class="wiki-container">
            <div class="wiki-sidebar">
                <button class="btn-secondary" style="width: 100%; justify-content: center;" onclick="showNewWikiModal()">
                    <i data-lucide="plus"></i> New Page
                </button>
                <ul class="wiki-page-list">
                    ${wikis.map((w, idx) => `
                        <li><a href="javascript:void(0)" onclick="loadWikiPage(${w.id})" class="${idx === 0 ? 'active' : ''}" id="wiki-link-${w.id}">${escapeHTML(w.title)}</a></li>
                    `).join('')}
                </ul>
            </div>
            <div class="wiki-content" id="wiki-render-area">
                ${wikis.length > 0 ? renderMarkdown(wikis[0].content) : '<p style="color: var(--text-secondary)">No pages yet. Create one!</p>'}
            </div>
        </div>
    `;
    lucide.createIcons();
}

window.loadWikiPage = async (id) => {
    const wikis = await fetchAPI(`/projects/${currentProjectId}/wikis`) || [];
    const wiki = wikis.find(w => w.id == id);
    if (wiki) {
        document.getElementById('wiki-render-area').innerHTML = `
            <div style="display: flex; justify-content: space-between; margin-bottom: 16px;">
                <h2 style="margin:0">${escapeHTML(wiki.title)}</h2>
                <button class="btn-secondary" onclick="editWikiModal(${wiki.id})"><i data-lucide="edit"></i> Edit</button>
            </div>
            ${renderMarkdown(wiki.content)}
        `;
        document.querySelectorAll('.wiki-page-list a').forEach(a => a.classList.remove('active'));
        document.getElementById(`wiki-link-${id}`).classList.add('active');
        lucide.createIcons();
    }
}

function renderMarkdown(content) {
    if(!content) return '';
    return `<div class="markdown-body">${marked.parse(content)}</div>`;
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
                <input type="text" id="p-name" class="form-control" autocomplete="off">
            </div>
            <div class="form-group">
                <label>Description</label>
                <textarea id="p-desc" class="form-control"></textarea>
            </div>
            <div class="form-group">
                <label>Project Template</label>
                <select id="p-template" class="form-control">
                    <option value="">None</option>
                    ${templates.map(t => `<option value="${t.id}">${escapeHTML(t.name)}</option>`).join('')}
                </select>
            </div>
        </div>
        <div class="modal-footer">
            <button class="btn-secondary" onclick="closeModal()">Cancel</button>
            <button class="btn-primary" onclick="submitNewProject()">Create</button>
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
                <input type="text" id="t-title" class="form-control" autocomplete="off">
            </div>
            <div class="form-group">
                <label>Description</label>
                <textarea id="t-desc" class="form-control"></textarea>
            </div>
        </div>
        <div class="modal-footer">
            <button class="btn-secondary" onclick="closeModal()">Cancel</button>
            <button class="btn-primary" onclick="submitNewTask()">Create</button>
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
                <textarea id="w-content" class="form-control" style="min-height:200px; font-family:monospace;"></textarea>
            </div>
        </div>
        <div class="modal-footer">
            <button class="btn-secondary" onclick="closeModal()">Cancel</button>
            <button class="btn-primary" onclick="submitNewWiki()">Save</button>
        </div>
    `);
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
            <ul style="margin-bottom: 24px; padding-left: 20px; color: var(--text-secondary)">
                ${templates.map(t => `<li>${escapeHTML(t.name)}</li>`).join('')}
                ${templates.length === 0 ? '<li>No templates found</li>' : ''}
            </ul>
            
            <h4 style="border-top: 1px solid var(--border-color); padding-top: 16px; margin-bottom: 16px;">Create New Template</h4>
            <div class="form-group">
                <label>Template Name</label>
                <input type="text" id="tpl-name" class="form-control" placeholder="e.g. Software Project">
            </div>
            <div class="form-group">
                <label>Fields (JSON Array)</label>
                <textarea id="tpl-fields" class="form-control" style="font-family:monospace; min-height: 100px;">[
  {"name": "Budget", "type": "number"},
  {"name": "Client", "type": "text"},
  {"name": "Due Date", "type": "date"}
]</textarea>
                <p style="font-size: 0.8rem; color: var(--text-secondary); margin-top: 4px;">Supported types: text, number, date</p>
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
