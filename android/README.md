# Nexus Project Manager: Android Client Implementation Plan

This document outlines the premium, production-grade technical architectural design, structural implementation strategy, and code patterns for the native Android client of the **Nexus Project Manager** (Nexus Backend REST server exposed in `server/app.py`).

---

## 1. Project Overview & Scope

The Nexus Android client delivers a secure, offline-first mobile application that maps precisely to the backend REST API:
- **Authentication**: Custom login, registration, and session logout powered by strict database-backed HTTP-Only cookie synchronization.
- **Projects & Custom Templating**: Dynamic field rendering and template-based project instantiation.
- **Kanban Task Boards**: Interactive status lane transitions, checklists (subtask serialization), multi-tag associations, and user assignees.
- **Hierarchical Wikis**: Deep dynamic tree rendering supporting infinite nesting via parent-child relations.
- **Global Search**: Sub-second full-text index wildcard search querying projects, tasks, and wiki pages.

### Platform Target Specs
- **Minimum SDK**: API 26 (Android 8.0 - Oreo) - *Ensures secure database encryption features and standard Java 8+ time library support.*
- **Target SDK**: API 34 (Android 14)
- **Language**: Kotlin 1.9.22+
- **UI Framework**: Jetpack Compose 1.6+ (Declarative UI)

---

## 2. Architecture & Modularization

The application uses **Clean Architecture** combined with **MVVM (Model-View-ViewModel)** and **Unidirectional Data Flow (UDF)**. 

### Data Flow & Clean Layers
```mermaid
graph TD
    UI[Compose Screen] -->|1. Emits User Event| VM[ViewModel]
    VM -->|2. Updates UI State| UI
    VM -->|3. Invokes| UC[Domain Use Case]
    UC -->|4. Queries Data| Repo[Repository Interface]
    RepoImpl[Repository Implementation] -.->|Implements| Repo
    RepoImpl -->|5a. Remote API Network Call| Network[Retrofit ApiService]
    RepoImpl -->|5b. Fetch / Cache Local Data| Cache[Room Database]
    Network -->|Set HttpOnly Cookie| OkHttp[OkHttpClient + PersistentCookieJar]
```

### Module Structure
We adopt a **feature-by-feature modular architecture** to guarantee isolated testing, fast parallel compilation, and a strict dependency graph:

```
├── build.gradle.kts
├── settings.gradle.kts
├── gradle/
│   └── libs.versions.toml
├── core/
│   ├── common/             # Flow Extensions, Result wrappers, Logging utilities
│   ├── network/            # Retrofit configurations, EncryptedCookieJar, ApiServices
│   ├── database/           # Room DB, Entity Definitions, TypeConverters
│   ├── model/              # Domain Entity Models (Clean, no API annotations)
│   └── designsystem/       # Material3 theme, Custom dynamic elements (Tree grid, colors)
└── features/
    ├── auth/               # User Authentication, Credentials Validation, Profiling
    ├── projects/           # Projects list, Creation flows, Template details
    ├── tasks/              # Kanban Lane View, Card Actions, Autocomplete Picker, Checklist
    └── wiki/               # Tree Navigation, Markdown view/edit
```

---

## 3. Project Setup & Dependency Configuration

### `gradle/libs.versions.toml`
We leverage Version Catalogs to synchronize dependencies cleanly across all modules:

```toml
[versions]
ktx = "1.12.0"
lifecycle = "2.7.0"
compose = "1.6.1"
composeCompiler = "1.5.8"
hilt = "2.50"
retrofit = "2.9.0"
okhttp = "4.12.0"
coroutines = "1.8.0"
room = "2.6.1"
securityCrypto = "1.1.0-alpha06"
kotlinxSerialization = "1.6.2"

[libraries]
androidx-core-ktx = { group = "androidx.core", name = "core-ktx", version.ref = "ktx" }
androidx-lifecycle-runtime-ktx = { group = "androidx.lifecycle", name = "lifecycle-runtime-ktx", version.ref = "lifecycle" }
androidx-lifecycle-viewmodel-compose = { group = "androidx.lifecycle", name = "lifecycle-viewmodel-compose", version.ref = "lifecycle" }
compose-ui = { group = "androidx.compose.ui", name = "ui", version.ref = "compose" }
compose-ui-graphics = { group = "androidx.compose.ui", name = "ui-graphics", version.ref = "compose" }
compose-material3 = { group = "androidx.compose.material3", name = "material3", version = "1.2.0" }
compose-tooling-preview = { group = "androidx.compose.ui", name = "ui-tooling-preview", version.ref = "compose" }
dagger-hilt = { group = "com.google.dagger", name = "hilt-android", version.ref = "hilt" }
dagger-hilt-compiler = { group = "com.google.dagger", name = "hilt-compiler", version.ref = "hilt" }
retrofit = { group = "com.squareup.retrofit2", name = "retrofit", version.ref = "retrofit" }
retrofit-converter-kotlinx = { group = "com.squareup.retrofit2", name = "converter-kotlinx-serialization", version = "2.9.0" }
okhttp-core = { group = "com.squareup.okhttp3", name = "okhttp", version.ref = "okhttp" }
okhttp-logging = { group = "com.squareup.okhttp3", name = "logging-interceptor", version.ref = "okhttp" }
coroutines-android = { group = "org.jetbrains.kotlinx", name = "kotlinx-coroutines-android", version.ref = "coroutines" }
kotlinx-serialization-json = { group = "org.jetbrains.kotlinx", name = "kotlinx-serialization-json", version.ref = "kotlinxSerialization" }
room-runtime = { group = "androidx.room", name = "room-runtime", version.ref = "room" }
room-compiler = { group = "androidx.room", name = "room-compiler", version.ref = "room" }
room-ktx = { group = "androidx.room", name = "room-ktx", version.ref = "room" }
security-crypto = { group = "androidx.security", name = "security-crypto", version.ref = "securityCrypto" }

[plugins]
hilt = { id = "com.google.dagger.hilt.android", version.ref = "hilt" }
kotlin-serialization = { id = "org.jetbrains.kotlin.plugin.serialization", version = "1.9.22" }
```

### `:core:network` `build.gradle.kts`
Modular plugin application structure:

```kotlin
plugins {
    id("com.android.library")
    id("org.jetbrains.kotlin.android")
    id("org.jetbrains.kotlin.plugin.serialization")
    id("kotlin-kapt")
}

android {
    namespace = "com.nexus.core.network"
    compileSdk = 34

    defaultConfig {
        minSdk = 26
        consumerProguardFiles("consumer-rules.pro")
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions {
        jvmTarget = "17"
    }
}

dependencies {
    implementation(project(":core:model"))
    implementation(project(":core:common"))
    
    implementation(libs.androidx.core.ktx)
    implementation(libs.okhttp.core)
    implementation(libs.okhttp.logging)
    implementation(libs.retrofit)
    implementation(libs.retrofit.converter.kotlinx)
    implementation(libs.kotlinx.serialization.json)
    implementation(libs.security.crypto)
    
    implementation(libs.dagger.hilt)
    kapt(libs.dagger.hilt.compiler)
}
```

---

## 4. Network & Persistent Session Cookie Management

The Nexus backend issues a secure `session_id` session token inside a `Set-Cookie` header during successful logins, requiring it to be transmitted inside subsequent incoming request headers. In order to handle this securely, the network layer uses a custom thread-safe `CookieJar` linked directly to Android’s **EncryptedSharedPreferences**.

### `EncryptedCookieJar.kt` (Core Network Layer)
```kotlin
package com.nexus.core.network.cookie

import android.content.Context
import androidx.security.crypto.EncryptedSharedPreferences
import androidx.security.crypto.MasterKey
import okhttp3.Cookie
import okhttp3.CookieJar
import okhttp3.HttpUrl
import java.util.concurrent.ConcurrentHashMap

class EncryptedCookieJar(context: Context) : CookieJar {
    private val masterKey = MasterKey.Builder(context)
        .setKeyScheme(MasterKey.KeyScheme.AES256_GCM)
        .build()

    private val sharedPrefs = EncryptedSharedPreferences.create(
        context,
        "nexus_secure_cookies",
        masterKey,
        EncryptedSharedPreferences.PrefKeyEncryptionScheme.AES256_SIV,
        EncryptedSharedPreferences.PrefValueEncryptionScheme.AES256_GCM
    )

    private val cookieCache = ConcurrentHashMap<String, Cookie>()

    init {
        // Hydrate cookie cache from local persistent encrypted store
        sharedPrefs.all.forEach { (key, value) ->
            if (value is String) {
                // Map the cookie string back into OkHttp representation
                Cookie.parse(HttpUrl.get("https://nexus-pm.internal"), value)?.let { cookie ->
                    if (cookie.expiresAt > System.currentTimeMillis()) {
                        cookieCache[key] = cookie
                    } else {
                        // Garbage collect expired entries
                        sharedPrefs.edit().remove(key).apply()
                    }
                }
            }
        }
    }

    @Synchronized
    override fun saveFromResponse(url: HttpUrl, cookies: List<Cookie>) {
        val editor = sharedPrefs.edit()
        cookies.forEach { cookie ->
            if (cookie.name == "session_id") {
                val cacheKey = "${url.host()}_${cookie.name}"
                cookieCache[cacheKey] = cookie
                editor.putString(cacheKey, cookie.toString())
            }
        }
        editor.apply()
    }

    @Synchronized
    override fun loadForRequest(url: HttpUrl): List<Cookie> {
        val validCookies = mutableListOf<Cookie>()
        val iterator = cookieCache.entries.iterator()
        
        while (iterator.hasNext()) {
            val entry = iterator.next()
            val cookie = entry.value
            if (cookie.expiresAt <= System.currentTimeMillis()) {
                sharedPrefs.edit().remove(entry.key).apply()
                iterator.remove() // Clear memory cache
            } else if (cookie.matches(url)) {
                validCookies.add(cookie)
            }
        }
        return validCookies
    }

    @Synchronized
    fun clearSession() {
        cookieCache.clear()
        sharedPrefs.edit().clear().apply()
    }
}
```

### Network Module Hilt Setup
Injecting the configured client into DI container guarantees session propagation for all interfaces:

```kotlin
@Module
@InstallIn(SingletonComponent::class)
object NetworkModule {

    @Provides
    @Singleton
    fun provideCookieJar(@ApplicationContext context: Context): EncryptedCookieJar {
        return EncryptedCookieJar(context)
    }

    @Provides
    @Singleton
    fun provideOkHttpClient(cookieJar: EncryptedCookieJar): OkHttpClient {
        return OkHttpClient.Builder()
            .cookieJar(cookieJar)
            .addInterceptor(HttpLoggingInterceptor().apply {
                level = HttpLoggingInterceptor.Level.BODY
            })
            .build()
    }

    @Provides
    @Singleton
    fun provideRetrofit(okHttpClient: OkHttpClient): Retrofit {
        val jsonConfig = Json { 
            ignoreUnknownKeys = true 
            coerceInputValues = true
        }
        return Retrofit.Builder()
            .baseUrl("https://nexus-pm.internal/api/")
            .client(okHttpClient)
            .addConverterFactory(jsonConfig.asConverterFactory("application/json".toMediaType()))
            .build()
    }
}
```

---

## 5. Data Layer & Retrofit Service Mapping

The backend API handles highly structured domain fields directly inside SQLite tables (such as checklists saved as raw serialized JSON lists in the `subtasks` column). The Data Layer correctly unpacks these values using custom converters.

### Data Transfer Objects & Domain Models

```kotlin
@Serializable
data class UserDto(
    val id: Int,
    val username: String,
    val email: String,
    @SerialName("avatar_url") val avatarUrl: String?
)

@Serializable
data class ProjectDto(
    val id: Int,
    val name: String,
    val description: String,
    val status: String,
    @SerialName("template_id") val templateId: Int?,
    @SerialName("custom_fields") val customFieldsJsonString: String // Parsed dynamic UI properties
)

@Serializable
data class TaskDto(
    val id: Int,
    @SerialName("project_id") val projectId: Int,
    val title: String,
    val description: String,
    val status: String,
    val priority: String,
    @SerialName("due_date") val dueDate: String?,
    @SerialName("subtasks") val subtasksJsonString: String, // Deserializes to List<SubtaskItem>
    val assignee: UserDto?,
    val tags: List<TagDto>
)

@Serializable
data class SubtaskItem(
    val title: String,
    val completed: Boolean
)

@Serializable
data class TagDto(
    val id: Int,
    val name: String,
    val color: String
)

@Serializable
data class WikiDto(
    val id: Int,
    @SerialName("project_id") val projectId: Int,
    val title: String,
    val content: String,
    @SerialName("parent_id") val parentId: Int?
)
```

### Retrofit Service Declarations

```kotlin
interface AuthApiService {
    @POST("auth/register")
    suspend fun register(@Body request: RegisterRequest): Response<RegisterResponse>

    @POST("auth/login")
    suspend fun login(@Body request: LoginRequest): Response<LoginResponse>

    @POST("auth/logout")
    suspend fun logout(): Response<LogoutResponse>

    @GET("auth/me")
    suspend fun getCurrentUser(): Response<UserDto>
}

interface ProjectApiService {
    @GET("projects")
    suspend fun getProjects(): List<ProjectDto>

    @POST("projects")
    suspend fun createProject(@Body project: CreateProjectRequest): ProjectDto

    @GET("projects/{id}")
    suspend fun getProjectDetails(@Path("id") projectId: Int): ProjectDto

    @PUT("projects/{id}")
    suspend fun updateProject(@Path("id") projectId: Int, @Body body: Map<String, String>): Response<Unit>

    @DELETE("projects/{id}")
    suspend fun deleteProject(@Path("id") projectId: Int): Response<Unit>
}

interface TaskApiService {
    @GET("projects/{id}/tasks")
    suspend fun getProjectTasks(@Path("id") projectId: Int): List<TaskDto>

    @POST("tasks")
    suspend fun createTask(@Body task: CreateTaskRequest): TaskDto

    @PUT("tasks/{id}")
    suspend fun updateTask(@Path("id") taskId: Int, @Body updates: Map<String, String>): Response<Unit>

    @DELETE("tasks/{id}")
    suspend fun deleteTask(@Path("id") taskId: Int): Response<Unit>

    @POST("tasks/{id}/comments")
    suspend fun addComment(@Path("id") taskId: Int, @Body body: CommentRequest): Response<Unit>
}

interface WikiApiService {
    @GET("projects/{id}/wikis")
    suspend fun getProjectWikis(@Path("id") projectId: Int): List<WikiDto>

    @POST("wikis")
    suspend fun createWiki(@Body wiki: CreateWikiRequest): WikiDto

    @PUT("wikis/{id}")
    suspend fun updateWiki(@Path("id") wikiId: Int, @Body body: Map<String, String>): Response<Unit>

    @DELETE("wikis/{id}")
    suspend fun deleteWiki(@Path("id") wikiId: Int): Response<Unit>
}
```

---

## 6. Domain Layer & Clean Use Cases

The Domain layer acts as the orchestrator of clean business logic and contains pure Kotlin functional code with no external dependencies (completely separated from android frameworks).

### Use Case Example: `GetProjectWikiTreeUseCase.kt`
This Use Case loads flat Wiki DTO records from repository storage and constructs an structured recursive folder hierarchy perfect for UI layout traversal:

```kotlin
package com.nexus.domain.usecase

import com.nexus.core.model.WikiPage
import com.nexus.domain.repository.WikiRepository
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.map
import javax.inject.Inject

class GetProjectWikiTreeUseCase @Inject constructor(
    private val wikiRepository: WikiRepository
) {
    suspend operator fun invoke(projectId: Int): Flow<List<WikiTreeNode>> {
        return wikiRepository.getWikisForProject(projectId).map { flatList ->
            buildTree(flatList, parentId = null)
        }
    }

    private fun buildTree(flatList: List<WikiPage>, parentId: Int?): List<WikiTreeNode> {
        return flatList
            .filter { it.parentId == parentId }
            .map { page ->
                WikiTreeNode(
                    page = page,
                    children = buildTree(flatList, page.id)
                )
            }
    }
}

data class WikiTreeNode(
    val page: WikiPage,
    val children: List<WikiTreeNode> = emptyList(),
    val isExpanded: Boolean = false // Presentation state managed in ViewModel
)
```

---

## 7. Presentation Layer (Jetpack Compose & ViewModels)

Nexus utilizes Jetpack Compose to display real-time interactive dashboards, custom template pickers, nested checklists, and deep trees.

### Screen 1: Auth Screen (Tabs & UI Validations)

The Auth feature screen utilizes dynamic state transitions matching credentials rules:

```kotlin
@Composable
fun AuthScreen(
    viewModel: AuthViewModel = hiltViewModel(),
    onAuthSuccess: () -> Unit
) {
    val uiState by viewModel.uiState.collectAsState()
    var isLoginTab by remember { mutableStateOf(true) }
    
    var username by remember { mutableStateOf("") }
    var email by remember { mutableStateOf("") }
    var password by remember { mutableStateOf("") }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .padding(24.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.Center
    ) {
        Text(
            text = "NEXUS PROJECT MANAGER",
            style = MaterialTheme.typography.headlineMedium.copy(fontWeight = FontWeight.Bold),
            color = MaterialTheme.colorScheme.primary
        )
        
        Spacer(modifier = Modifier.height(32.dp))

        TabRow(selectedTabIndex = if (isLoginTab) 0 else 1) {
            Tab(selected = isLoginTab, onClick = { isLoginTab = true }) {
                Text("Login", modifier = Modifier.padding(16.dp))
            }
            Tab(selected = !isLoginTab, onClick = { isLoginTab = false }) {
                Text("Register", modifier = Modifier.padding(16.dp))
            }
        }

        Spacer(modifier = Modifier.height(24.dp))

        OutlinedTextField(
            value = username,
            onValueChange = { username = it },
            label = { Text("Username or Email") },
            modifier = Modifier.fillMaxWidth()
        )

        if (!isLoginTab) {
            Spacer(modifier = Modifier.height(16.dp))
            OutlinedTextField(
                value = email,
                onValueChange = { email = it },
                label = { Text("Email Address") },
                modifier = Modifier.fillMaxWidth()
            )
        }

        Spacer(modifier = Modifier.height(16.dp))
        OutlinedTextField(
            value = password,
            onValueChange = { password = it },
            label = { Text("Password") },
            visualTransformation = PasswordTransformation(),
            modifier = Modifier.fillMaxWidth()
        )

        Spacer(modifier = Modifier.height(24.dp))

        Button(
            onClick = {
                if (isLoginTab) {
                    viewModel.login(username, password)
                } else {
                    viewModel.register(username, email, password)
                }
            },
            modifier = Modifier.fillMaxWidth(),
            enabled = username.isNotEmpty() && password.length >= 6
        ) {
            if (uiState.isLoading) {
                CircularProgressIndicator(color = Color.White, modifier = Modifier.size(24.dp))
            } else {
                Text(if (isLoginTab) "Sign In" else "Create Account")
            }
        }

        uiState.errorMessage?.let { error ->
            Spacer(modifier = Modifier.height(16.dp))
            Text(error, color = MaterialTheme.colorScheme.error)
        }
        
        LaunchedEffect(uiState.isSuccess) {
            if (uiState.isSuccess) onAuthSuccess()
        }
    }
}
```

---

### Screen 2: Kanban Board Screen (LazyRow Columns & Swipe Gestures)

A custom horizontal Kanban board with sticky header columns ("To Do", "In Progress", "Review", "Done") built using optimized nested Lazy layouts:

```kotlin
@Composable
fun KanbanBoardScreen(
    projectId: Int,
    viewModel: KanbanViewModel = hiltViewModel()
) {
    val uiState by viewModel.uiState.collectAsState()

    LaunchedEffect(projectId) {
        viewModel.loadTasks(projectId)
    }

    Scaffold(
        topBar = { TopAppBar(title = { Text("Kanban Board") }) }
    ) { paddingValues ->
        if (uiState.isLoading) {
            Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                CircularProgressIndicator()
            }
        } else {
            // Horizontal lane scrolling
            LazyRow(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(paddingValues),
                contentPadding = PaddingValues(16.dp),
                horizontalArrangement = Arrangement.spacedBy(16.dp)
            ) {
                val lanes = listOf("To Do", "In Progress", "Review", "Done")
                items(lanes) { lane ->
                    val laneTasks = uiState.tasks.filter { it.status == lane }
                    KanbanColumn(
                        title = lane,
                        tasks = laneTasks,
                        onTaskStatusChange = { taskId, newStatus ->
                            viewModel.moveTask(taskId, newStatus)
                        }
                    )
                }
            }
        }
    }
}

@Composable
fun KanbanColumn(
    title: String,
    tasks: List<Task>,
    onTaskStatusChange: (Int, String) -> Unit,
    modifier: Modifier = Modifier
) {
    Column(
        modifier = modifier
            .width(280.dp)
            .fillMaxHeight()
            .background(
                color = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.5f),
                shape = RoundedCornerShape(12.dp)
            )
            .padding(12.dp)
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically
        ) {
            Text(
                text = title,
                style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.Bold)
            )
            Badge { Text("${tasks.size}") }
        }

        Spacer(modifier = Modifier.height(12.dp))

        // Vertically scrollable tasks in this lane
        LazyColumn(
            verticalArrangement = Arrangement.spacedBy(8.dp),
            modifier = Modifier.weight(1f)
        ) {
            items(tasks, key = { it.id }) { task ->
                TaskKanbanCard(
                    task = task,
                    onMoveStatus = { newStatus -> onTaskStatusChange(task.id, newStatus) }
                )
            }
        }
    }
}

@Composable
fun TaskKanbanCard(
    task: Task,
    onMoveStatus: (String) -> Unit
) {
    Card(
        modifier = Modifier.fillMaxWidth(),
        shape = RoundedCornerShape(8.dp)
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(12.dp)
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween
            ) {
                PriorityBadge(task.priority)
                Text(
                    text = task.dueDate ?: "No Due Date",
                    style = MaterialTheme.typography.bodySmall,
                    color = Color.Gray
                )
            }

            Spacer(modifier = Modifier.height(8.dp))
            
            Text(
                text = task.title,
                style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.Bold)
            )

            if (task.description.isNotEmpty()) {
                Spacer(modifier = Modifier.height(4.dp))
                Text(
                    text = task.description,
                    style = MaterialTheme.typography.bodySmall,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis
                )
            }

            Spacer(modifier = Modifier.height(8.dp))
            
            // Nested Tag list
            FlowRow(
                mainAxisSpacing = 4.dp,
                crossAxisSpacing = 4.dp
            ) {
                task.tags.forEach { tag ->
                    Box(
                        modifier = Modifier
                            .background(Color(android.graphics.Color.parseColor(tag.color)), RoundedCornerShape(4.dp))
                            .padding(horizontal = 6.dp, vertical = 2.dp)
                    ) {
                        Text(tag.name, color = Color.White, style = MaterialTheme.typography.labelSmall)
                    }
                }
            }

            // Subtask completion metric
            if (task.subtasks.isNotEmpty()) {
                val completed = task.subtasks.count { it.completed }
                Spacer(modifier = Modifier.height(8.dp))
                LinearProgressIndicator(
                    progress = completed.toFloat() / task.subtasks.size,
                    modifier = Modifier.fillMaxWidth().height(4.dp)
                )
                Text(
                    text = "$completed/${task.subtasks.size} subtasks",
                    style = MaterialTheme.typography.labelSmall,
                    color = Color.DarkGray
                )
            }
        }
    }
}
```

---

### Screen 3: Inductive Wiki Tree View

The wiki document layout handles self-referencing hierarchical relationships. Using a dynamic recursive layout, child tree layouts inherit dynamic indentation matching their recursive depth:

```kotlin
@Composable
fun WikiTreeScreen(
    projectId: Int,
    viewModel: WikiTreeViewModel = hiltViewModel()
) {
    val treeState by viewModel.wikiTree.collectAsState()

    LaunchedEffect(projectId) {
        viewModel.fetchWikiTree(projectId)
    }

    LazyColumn(modifier = Modifier.fillMaxSize().padding(16.dp)) {
        items(treeState) { rootNode ->
            WikiTreeNodeView(node = rootNode, depth = 0, onNodeClick = { viewModel.toggleNode(it) })
        }
    }
}

@Composable
fun WikiTreeNodeView(
    node: WikiTreeNode,
    depth: Int,
    onNodeClick: (Int) -> Unit
) {
    Column {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .clickable { onNodeClick(node.page.id) }
                .padding(leading = (depth * 16).dp, top = 8.dp, bottom = 8.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            Icon(
                imageVector = if (node.children.isNotEmpty()) {
                    if (node.isExpanded) Icons.Default.KeyboardArrowDown else Icons.Default.KeyboardArrowRight
                } else {
                    Icons.Default.Description
                },
                contentDescription = "Node status indicator",
                tint = MaterialTheme.colorScheme.primary
            )
            Spacer(modifier = Modifier.width(8.dp))
            Text(
                text = node.page.title,
                style = MaterialTheme.typography.bodyMedium.copy(fontWeight = FontWeight.Medium)
            )
        }

        if (node.isExpanded) {
            node.children.forEach { childNode ->
                WikiTreeNodeView(node = childNode, depth = depth + 1, onNodeClick = onNodeClick)
            }
        }
    }
}
```

---

### Screen 4: Autocomplete User & Task Picker

This UI element is critical when assigning users or creating checklist dependencies. It uses a live flow search query state to filter potential target targets dynamically:

```kotlin
@Composable
fun AutocompleteUserPicker(
    users: List<User>,
    selectedUser: User?,
    onUserSelected: (User) -> Unit,
    modifier: Modifier = Modifier
) {
    var query by remember { mutableStateOf("") }
    var isExpanded by remember { mutableStateOf(false) }
    
    val filteredUsers = remember(query, users) {
        users.filter { it.username.contains(query, ignoreCase = true) }
    }

    ExposedDropdownMenuBox(
        expanded = isExpanded,
        onExpandedChange = { isExpanded = !isExpanded }
    ) {
        OutlinedTextField(
            value = selectedUser?.username ?: query,
            onValueChange = {
                query = it
                isExpanded = true
            },
            label = { Text("Assign User") },
            trailingIcon = { ExposedDropdownMenuDefaults.TrailingIcon(expanded = isExpanded) },
            modifier = modifier.menuAnchor()
        )

        if (filteredUsers.isNotEmpty() && isExpanded) {
            ExposedDropdownMenu(
                expanded = isExpanded,
                onDismissRequest = { isExpanded = false }
            ) {
                filteredUsers.forEach { user ->
                    DropdownMenuItem(
                        text = {
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                AsyncImage(
                                    model = user.avatarUrl,
                                    contentDescription = "User Avatar",
                                    modifier = Modifier.size(24.dp).clip(CircleShape)
                                )
                                Spacer(modifier = Modifier.width(8.dp))
                                Text(user.username)
                            }
                        },
                        onClick = {
                            onUserSelected(user)
                            query = ""
                            isExpanded = false
                        }
                    )
                }
            }
        }
    }
}
```

---

## 8. Offline Persistence Architecture

To guarantee dynamic responsiveness when offline, Nexus relies on **Room** as a Single Source of Truth (SSOT). All API operations first mutate local storage, then sync with network endpoints in the background:

```kotlin
@Database(
    entities = [ProjectEntity::class, TaskEntity::class, WikiEntity::class],
    version = 1,
    exportSchema = false
)
@TypeConverters(NexusConverters::class)
abstract class NexusDatabase : RoomDatabase() {
    abstract fun projectDao(): ProjectDao
    abstract fun taskDao(): TaskDao
    abstract fun wikiDao(): WikiDao
}

// Room Type Converter handling custom serialized fields
class NexusConverters {
    @TypeConverter
    fun fromSubtasksList(value: List<SubtaskItem>): String {
        return Json.encodeToString(value)
    }

    @TypeConverter
    fun toSubtasksList(value: String): List<SubtaskItem> {
        return Json.decodeFromString(value)
    }
}
```

---

## 9. Implementation Roadmap & Release Checklist

```
┌─────────────────────────────────────────────────────────────┐
│ 1. Project Initialization & Modular Setup                 [ ]│
│    - Set Gradle Versions & Version Catalog Configurations    │
│    - Create :core and :features structures                  │
├─────────────────────────────────────────────────────────────┤
│ 2. Network Layer Core Integration                         [ ]│
│    - Implement EncryptedCookieJar for HttpOnly cookies      │
│    - Define Dagger-Hilt scopes & OkHttp network interfaces  │
├─────────────────────────────────────────────────────────────┤
│ 3. Database Layer Cache Definition                        [ ]│
│    - Construct SQLite database entity models using Room      │
│    - Define TypeConverters for complex lists & values       │
├─────────────────────────────────────────────────────────────┤
│ 4. Implementation of Core Business Use-Cases              [ ]│
│    - Develop authentication, CRUD tasks, and tree hierarchies│
├─────────────────────────────────────────────────────────────┤
│ 5. UX/UI Screen Implementation                            [ ]│
│    - Compose Auth Screen, Kanban Lanes, and Wiki views      │
├─────────────────────────────────────────────────────────────┤
│ 6. End-to-End API Integration & Offline Validation        [ ]│
│    - Perform complete system manual & automatic end testing│
└─────────────────────────────────────────────────────────────┘
```
