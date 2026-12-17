# 认证模块 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 在现有验证码 + JWT 登录基础上补齐认证闭环：提供当前用户信息/角色/权限聚合接口（`GET /api/v1/users/me` 返回 `UserMeRead`）、统一 401/403 前端处理、建立全局 `AuthContext` 登录态与 `usePermission` 权限判断，并为授权模块提供共享权限常量与匹配工具 `src/core/permissions.py`。

**Architecture:** 后端保持无状态 JWT（HS256，30 分钟）；`get_current_user` 仍负责 token 解析与用户有效性检查；新增共享权限核心工具 `src/core/permissions.py`（内置角色/权限目录、旧编码映射、超级管理员判定、权限聚合与通配匹配），`/users/me` 通过它聚合当前用户角色与权限集合。前端在 `ApiClient` 统一把业务码 401 转为“清理登录态并跳转 `/login`”、业务码 403 转为可识别的 `ApiError`；新增 `AuthContext` 负责登录后/刷新时调用 `authService.getCurrentUser()` 加载用户与权限，并在 `AuthGuard` 中等待初始化完成后再决定放行或跳转。

**Tech Stack:** FastAPI + Pydantic v2 + SQLAlchemy 2.0 async + PyJWT + bcrypt + fakeredis/Redis；React 19 + TypeScript + React Router 7 + Vite + Tailwind。

**Spec:** [docs/prd/PROJECT_SPEC_V2.md](../../prd/PROJECT_SPEC_V2.md)

## Global Constraints

- 沿用现有登录接口 `POST /api/v1/auth/login`、验证码接口 `GET/POST /api/v1/captcha`、JWT（HS256，30 分钟，payload 含 `sub` 字符串用户 ID、`username`、`email`、`iat`、`exp`）；不新增 refresh token、服务端登出、密码找回、SSO/OAuth。
- **未携带 Authorization 头也属于未登录**：`OAuth2PasswordBearer` 必须设置 `auto_error=False`，由 `get_current_user` 在 token 为空/格式错误时统一抛 `BizException(code=401, message="未登录或 token 已过期")`，保证返回 HTTP 200 + 统一响应 `{"code":401,...}`（与 PRD 3.1.3 / 3.5 一致），不得让 FastAPI 直接返回 HTTP 401 `{"detail":"Not authenticated"}`。
- 登录失败保持现有业务码：验证码相关 10001/10002、用户不存在/验证码错误 10002（沿用现状不修改）、密码错误 10003、用户禁用 10004；不改为 401（401 专用于“未登录或 token 失效”）。
- 统一响应 `ResponseSchema`；`BizException` 保持 HTTP 200 + 业务码 `code` 的现有约定。
- 401 场景：未携带 token、token 非法/过期、用户不存在、账号被禁用/被删除；403 场景：已登录但缺少权限（由授权模块产生，前端在 `ApiClient` 中统一识别为 `ApiError(code=403)` 且不清登录态）。
- 权限校验不在 JWT 中缓存权限列表；`get_current_user` 与 `/users/me` 每次从数据库通过 `lazy="selectin"` 关系读取最新角色/权限。
- 公开接口：`GET /health`、`/docs`、`/redoc`、`/openapi.json`、`GET/POST /api/v1/captcha`、`POST /api/v1/auth/login`；`GET /api/v1/users/me` 仅要求登录，不要求额外权限点。
- 权限编码统一 `模块:操作`；超级管理员（`is_superuser=true` 或角色编码 `admin`）的 `permissions` 返回 `["*"]`。
- 前端 `app/.env.local`：`VITE_USE_MOCK=false`、`VITE_API_BASE=http://localhost:8080/api/v1`；mock 模式需保持可编译/可演示兼容。
- 本阶段只写计划文档，不修改 Python/TypeScript 源码。

## Review Focus

1. **token 过期/非法/缺失时的 401 处理**：未携带 Authorization 头、非法 token、过期 token、禁用/删除用户访问受保护接口（包括 `/users/me`）都必须返回 HTTP 200 + 业务码 401（通过 `OAuth2PasswordBearer(auto_error=False)` 在 `get_current_user` 内统一抛 `BizException(code=401)`）；前端清理 token/用户状态并跳转 `/login`；若当前已在 `/login` 不得反复整页刷新造成死循环；网络异常/5xx 不清 token，显示重试；登录接口自身的失败（10002/10003 等）不得被误判为 401。
2. **禁用/删除用户的旧 token**：用户被禁用后使用未过期 token 请求必须返回业务码 401（`get_current_user` 现有检查保留）；`/users/me` 必须返回 401 而不是 500 或空数据。
3. **多角色权限聚合与超级管理员**：普通用户多个角色的权限并集去重并按字典序排序；同一权限被多个角色持有时只出现一次；`admin` 角色或 `is_superuser=true` 返回 `["*"]`。
4. **通配匹配边界**：`has_permission(codes, "agent:read")` 对 `["*"]`、`["agent:*"]`、`["agent:read"]` 为真；对 `["agent:create"]`、`["agent"]`、`[]` 为假；不把 `agent:*` 误匹配到 `agentX:read`。
5. **页面刷新首屏不误跳转**：有 token 时 `AuthGuard` 必须等待 `AuthContext.loading=false` 后再判断：加载成功渲染受保护页面，加载失败（如 token 过期）跳转 `/login`，加载中显示占位加载态而非闪现登录页。

---

## 一、模块边界与现状基线

### 1.1 模块职责

| 子模块 | 职责 | 现有位置 |
|--------|------|----------|
| 验证码 | 生成 4 位字符图片验证码，存 fakeredis/Redis（5 分钟），登录前校验并删除 | `src/modules/captcha/` |
| 登录认证 | 校验验证码 → 用户存在 → 启用 → bcrypt 密码 → 更新 `last_login` → 签发 JWT | `src/modules/auth/` |
| 当前用户解析 | 解析 Bearer token → 查询用户 → 检查启用状态 | `src/core/deps.py:get_current_user` |
| 当前用户信息 | 返回用户资料、角色、权限集合 | `src/modules/user/api.py:GET /users/me`（本期扩展） |
| 权限核心工具 | 内置目录、通配匹配、超级管理员判定、权限聚合 | `src/core/permissions.py`（本期新增） |
| 前端认证服务 | 验证码/登录/登出/获取当前用户 | `app/src/services/auth.ts`、`api/auth.ts`、`mock/auth.ts` |
| 前端登录态 | 保存用户/权限，启动刷新加载，登出清理 | `app/src/contexts/AuthContext.tsx`（本期新增） |
| 前端请求处理 | 统一业务码 401/403 处理，抛出 `ApiError` | `app/src/services/api/client.ts`（本期修改） |

### 1.2 现有实现要点（事实基线）

- `src/core/deps.py:get_current_user` 使用 `oauth2_scheme` 提取 Bearer token，`verify_jwt` 解码后用 `payload["sub"]` 转 `int` 查 `User`；异常统一 `BizException(code=401, ...)`；检查 `user.is_active`，否则 `BizException(code=401, message="账号已被禁用")`。
- `src/modules/auth/service.py:AuthService.login` 返回 `TokenResponse(access_token, token_type="bearer")`，payload 目前包含 `sub`（str）、`username`、`email`。
- `src/modules/user/api.py:GET /users/me` 目前使用 `UserRead`（仅 `id/username/email/is_active`），依赖 `get_current_user`。
- `User` 模型 `roles` 关系为 `lazy="selectin"`；`Role.permissions` 关系为 `lazy="selectin"`（访问 `user.roles` 时自动加载权限）。
- 前端 `ApiClient` 目前只判断 HTTP 401；业务码非 200 仅抛普通 `Error`；`AuthGuard` 仅判断 `authService.isLoggedIn()`（token 是否存在）。
- 前端 `api/auth.ts` 直接使用 `fetch`（不经 `apiClient`）处理验证码与登录。

---

## 二、架构设计

### 2.1 登录与权限加载流程

```mermaid
sequenceDiagram
    participant U as 用户
    participant Login as Login 页面
    participant Auth as authService
    participant Ctx as AuthContext
    participant API as FastAPI /api/v1
    participant DB as SQLite/MySQL

    U->>Login: 输入用户名/密码/验证码并提交
    Login->>Auth: login({username,password,captcha_key,captcha_code})
    Auth->>API: POST /auth/login
    API->>DB: 验证用户/密码，更新 last_login
    API-->>Auth: {access_token, token_type}
    Auth->>Auth: tokenStorage.set(token)
    Login->>Ctx: refreshCurrentUser()
    Ctx->>API: GET /users/me (Bearer token)
    API->>DB: get_current_user → roles/permissions(selectin)
    API-->>Ctx: UserMeRead{...,roles,permissions}
    Ctx->>Ctx: 保存 user/permissions；loading=false
    Login->>Login: navigate('/')
```

### 2.2 启动/刷新初始化流程

```mermaid
flowchart TD
    Start["应用启动 main.tsx → AuthProvider"] --> HasToken{"localStorage 有 access_token?"}
    HasToken -->|"否"| NoUser["user=null, loading=false"]
    HasToken -->|"是"| CallMe["authService.getCurrentUser()<br/>GET /users/me"]
    CallMe -->|"200 业务码 200"| SetUser["保存 user/permissions, loading=false"]
    CallMe -->|"业务码 401 / 网络异常"| Clear["clearAuth(): 清 token/user, user=null, loading=false"]
    SetUser --> Guard{"AuthGuard: loading?"}
    Clear --> Guard
    NoUser --> Guard
    Guard -->|"loading=true"| Spinner["渲染加载占位（不跳转）"]
    Guard -->|"未登录"| ToLogin["Navigate /login"]
    Guard -->|"已登录"| Render["渲染受保护页面"]
```

### 2.3 响应处理与 `ApiError` 约定

| 情况 | `ApiClient.handleResponse` 行为 |
|------|--------------------------------|
| HTTP 状态 401 或响应体 `json.code === 401` | 调用 `clearAuthAndRedirectToLogin()`：`tokenStorage.remove()`、`localStorage.removeItem('user')`；若当前 `window.location.pathname !== '/login'` 则 `window.location.href = '/login'`；随后抛出 `ApiError(message ?? '未登录或 token 已过期', 401)` |
| 响应体 `json.code === 403` | 不清除 token/用户状态；抛出 `ApiError(json.message ?? '无权限执行此操作', 403)` |
| 响应体 `json.code` 存在且非 200/0（其他业务码） | 抛出 `ApiError(json.message ?? '请求失败', json.code)` |
| HTTP 非 2xx 且非 401 | 抛出 `ApiError(json?.message ?? 'API Error: <status>', json?.code ?? res.status)`（保留可读消息） |
| HTTP 200 且 `json.code` 为 200/0 或缺省 | 返回 `json.data !== undefined ? json.data : json` |

> 说明：`client.ts` 导出 `clearAuthAndRedirectToLogin(): void`，供 `ApiClient` 与使用原生 `fetch` 的服务（如智能助手 SSE 服务）复用同一 401 处理逻辑。登录/验证码在 `api/auth.ts` 使用独立 `fetch`；其失败（如 10003 密码错误）不触发 401 跳转。`getCurrentUser()` 通过 `apiClient.get('/users/me')` 调用，享受 401/403 统一处理。

---

## 三、接口契约设计

### 3.1 `POST /api/v1/auth/login`（保持）

- 请求体：`LoginRequest {username: str, password: str, captcha_key: str, captcha_code: str}`
- 成功响应：`ResponseSchema[TokenResponse]`，`TokenResponse {access_token: str, token_type: str = "bearer"}`
- 错误：验证码不存在/过期 10001、验证码错误 10002、用户不存在 10002（现有）、密码错误 10003、用户禁用 10004；不返回 401。

### 3.2 `GET /api/v1/captcha`、`POST /api/v1/captcha`（保持）

- 保持现有 `CaptchaRead {key, image}` 与 `CaptchaVerifyRequest {key, code}`；公开接口。

### 3.3 `GET /api/v1/users/me`（扩展）

- 鉴权：`Depends(get_current_user)`，仅要求登录；返回当前用户完整资料、角色与权限。
- 响应：`ResponseSchema[UserMeRead]`
- `UserMeRead`（`src/modules/user/schema.py` 新增/调整）：

| 字段 | 类型 | 说明 |
|------|------|------|
| `id` | `int` | 用户 ID |
| `username` | `str` | 用户名 |
| `email` | `str` | 邮箱 |
| `is_active` | `bool` | 是否启用 |
| `is_superuser` | `bool` | 是否超级管理员 |
| `roles` | `list[RoleBriefRead]` | 当前用户角色列表（`id: int`, `code: str`, `name: str`） |
| `permissions` | `list[str]` | 权限编码去重排序集合；超级管理员返回 `["*"]` |

- `RoleBriefRead`：`id: int`、`code: str`、`name: str`，`model_config = {"from_attributes": True}`。
- 权限聚合规则由 `src/core/permissions.py:get_user_permission_codes(user)` 提供（见第四章）。`permissions` 为所有角色权限的并集，去重并按字典序排序；超级管理员/拥有 `admin` 角色返回 `["*"]`。
- 现有公开字段 `UserRead` 保留其余接口（用户列表/搜索等）继续使用，不破坏现有契约。

---

## 四、接口定义（模块内函数与组件契约）

### 4.1 后端 `src/core/permissions.py`（新增）

**常量（授权模块、DB 计划共用，名称与含义必须一致）：**

| 名称 | 类型/结构 | 内容 |
|------|-----------|------|
| `ADMIN_ROLE_CODE` | `str` | `"admin"` |
| `BUILTIN_ROLE_CODES` | `frozenset[str]` | `{"admin", "operator", "viewer"}` |
| `BUILTIN_ROLES` | `tuple[tuple[str, str, str], ...]` | `(code, name, description)` 三项：admin 管理员/operator 运营人员/viewer 只读访客 |
| `BUILTIN_PERMISSIONS` | `tuple[tuple[str, str, str], ...]` | `(code, name, description)` 共 50 条，权威内容见 PRD 3.2.3；顺序按模块分组便于页面展示 |
| `BUILTIN_PERMISSION_CODES` | `frozenset[str]` | 由 `BUILTIN_PERMISSIONS` 派生的 code 集合 |
| `DEFAULT_ROLE_PERMISSIONS` | `dict[str, tuple[str, ...]]` | `admin`: 全部内置权限；`operator`: 25 项业务权限；`viewer`: 8 项只读权限（显式编码，不使用通配） |
| `LEGACY_PERMISSION_MAP` | `dict[str, tuple[str, ...]]` | 旧编码→新编码元组，覆盖 PRD 3.3.3 / 数据库计划 5.2 节全部旧编码；其中 `user:create`/`user:update`/`user:delete` 映射为自身（已是新目录编码）；迁移检测时仅将“键存在且不在 `BUILTIN_PERMISSION_CODES` 中”的旧编码视为需迁移清理的旧编码 |

**函数签名：**

| 函数 | 签名 | 行为 |
|------|------|------|
| `is_super_admin` | `(user: User) -> bool` | `bool(user.is_superuser)` 或 `any(role.code == ADMIN_ROLE_CODE for role in user.roles)` |
| `get_user_permission_codes` | `(user: User) -> list[str]` | `is_super_admin(user)` 为真返回 `["*"]`；否则遍历 `user.roles` → `role.permissions` 收集 `p.code`，去重后 `sorted()` 返回 |
| `has_permission` | `(permission_codes: Iterable[str], required_code: str) -> bool` | `"*"` 命中全部；`required_code` 精确命中；存在以 `:` 结尾的通配码（`p.endswith(":*")` 且 `required_code.startswith(p[:-1])`）命中；否则 `False` |

**约束：**
- `get_user_permission_codes` 依赖模型已配置的 `lazy="selectin"`（`User.roles` 与 `Role.permissions`），不得在函数中额外发起查询。
- 不修改 JWT 结构；不把权限写入 token。
- `has_permission` 对 `required_code` 本身含通配符的情况不做特殊放宽（按接口需要的显式编码校验）。

### 4.2 前端类型与服务契约

**`app/src/services/api/auth.ts` 新增类型与接口：**

| 名称 | 定义 |
|------|------|
| `RoleBrief` | `{ id: number; code: string; name: string }` |
| `UserMe` | `{ id: number; username: string; email: string; is_active: boolean; is_superuser: boolean; roles: RoleBrief[]; permissions: string[] }` |
| `apiAuthService.getCurrentUser` | `() => Promise<UserMe>`，实现调用 `apiClient.get('/users/me')` |
| `mockAuthService.getCurrentUser` | `() => Promise<UserMe>`，返回超级管理员 mock（`id:1`, `username` 取本地 user 或 `'admin'`, `email`, `is_active:true`, `is_superuser:true`, `roles:[{id:1,code:'admin',name:'管理员'}]`, `permissions:['*']`） |
| `authService.getCurrentUser` | 由 `app/src/services/auth.ts` 现有 `USE_MOCK ? mockAuthService : apiAuthService` 切换导出 |
| `authService.logout` | 现有：清除 token 与 `localStorage.user` |

**`app/src/services/api/client.ts` 新增/修改：**

- 导出 `class ApiError extends Error { readonly code: number; constructor(message: string, code: number) }`（确保 TypeScript 中可 `instanceof ApiError` 与读取 `error.code`）。
- 导出 `clearAuthAndRedirectToLogin(): void`：清除 `tokenStorage` 与 `localStorage.user`；仅当 `window.location.pathname !== '/login'` 时跳转 `/login`。
- `handleResponse` 按第二章 2.3 节行为处理 401/403/其他业务码。
- 保留 `tokenStorage` 导出（`get/set/remove`）。

**`app/src/lib/permissions.ts`（新增）：**

- `export function hasPermissionCode(permissions: string[], isSuperuser: boolean, requiredCode: string): boolean`：`isSuperuser` 为真或 `permissions` 含 `"*"` 返回 `true`；否则精确匹配或 `模块:*` 通配匹配逻辑与后端 `has_permission` 一致。
- `export const BUILTIN_ROLE_CODES`（`admin`/`operator`/`viewer`）与 `export const BUILTIN_PERMISSION_CODES`（50 个内置权限编码，与 PRD 3.2.3 一致）：供授权模块前端用于判断内置角色/权限（显示“内置”徽标、隐藏删除入口）。

**`app/src/contexts/AuthContext.tsx`（新增）：**

| 成员 | 类型/签名 | 行为 |
|------|-----------|------|
| `AuthProvider` | React 组件，props `{ children: React.ReactNode }` | 提供 context；挂载时若 `tokenStorage.get()` 存在则调用 `refreshCurrentUser()`，否则 `loading=false` |
| `useAuth` | `() => AuthContextValue` | 在 Provider 外使用抛错提示 |
| `user` | `UserMe \| null` | 当前用户 |
| `loading` | `boolean` | 初始化/刷新加载中，初始值为 `!!tokenStorage.get()` |
| `error` | `string \| null` | 非 401 的加载失败提示（如网络异常/后端 5xx），用于 AuthGuard 显示重试界面 |
| `isAuthenticated` | `boolean` | `!!user && !!tokenStorage.get()` |
| `permissions` | `string[]` | `user?.permissions ?? []` |
| `isSuperuser` | `boolean` | `user?.is_superuser ?? false` |
| `refreshCurrentUser` | `() => Promise<UserMe \| null>` | 有 token 时调用 `authService.getCurrentUser()`；成功保存 `user`、清空 `error` 返回用户；捕获 `ApiError` 且 `code === 401` 时 `clearAuth()` 返回 `null`（401 的清 token/跳转由 `ApiClient` 统一执行）；其他错误（网络/5xx）保留 token、设置 `error="加载用户信息失败，请重试"`、返回 `null`（不抛未捕获异常） |
| `clearAuth` | `() => void` | 清除 token、`localStorage.user` 并置 `user=null` |
| `logout` | `() => void` | 调用 `authService.logout()` 后置 `user=null` |

**`app/src/hooks/usePermission.ts`（新增）：**

- `usePermission(): { hasPermission: (code: string) => boolean; isSuperuser: boolean; permissions: string[] }`：读取 `useAuth()`，内部调用 `hasPermissionCode(permissions, isSuperuser, code)`。

**`app/src/components/AuthGuard.tsx`（修改）：**

- 使用 `useAuth()`：
  - `loading === true`：返回轻量加载占位（如居中“加载中…”或空容器），不跳转。
  - `loading === false && !user && error`：返回加载失败界面（提示 `error` 与“重试”按钮，点击调用 `refreshCurrentUser()`），不跳转登录页。
  - `loading === false && !user`（无错误，即 401 已清理登录态或本无 token）：`<Navigate to="/login" state={{ from: location }} replace />`。
  - 已登录：渲染 `children`。

**`app/src/main.tsx`（修改）：** 用 `<AuthProvider>` 包裹 `<App />`。

**`app/src/pages/Login.tsx`（修改）：**

- 引入 `useAuth()`；提交成功后调用 `refreshCurrentUser()`，返回用户才 `navigate('/')`；若返回 `null` 则设置错误“登录成功但用户信息加载失败，请重试”，不跳转。
- 初始已登录检测改为：`const { user, loading, refreshCurrentUser } = useAuth()`；当 `loading === false` 且存在 token 时 `/users/me` 已由 Provider 加载完成，若 `user` 非空则 `navigate('/', { replace: true })`。避免在加载中或已经跳到 `/login` 时反复请求。
- 登录失败错误展示沿用现有红色提示区；`authService.login` 成功后 token 已存储。

---

## 五、数据库设计（认证相关）

- 复用现有 `users / roles / permissions / user_roles / role_permissions` 表，无 DDL 变更；字段与关系详见 [数据库设计-plan.md](./数据库设计-plan.md)。
- 认证模块读写：`users`（登录查询/`last_login` 更新/`/users/me` 查询）、`roles` + `permissions` + 关联表（经 `lazy="selectin"` 读取权限聚合）。
- 密码字段 `users.hashed_password` 仅内部使用；`UserMeRead` 不返回该字段。

```mermaid
erDiagram
    users ||--o{ user_roles : "分配"
    roles ||--o{ user_roles : "属于"
    roles ||--o{ role_permissions : "拥有"
    permissions ||--o{ role_permissions : "授予"
    users {
        BIGINT id PK
        VARCHAR username UK
        VARCHAR email UK
        VARCHAR hashed_password
        BOOLEAN is_active
        BOOLEAN is_superuser
        DATETIME last_login
    }
    roles {
        BIGINT id PK
        VARCHAR code UK
        VARCHAR name
    }
    permissions {
        BIGINT id PK
        VARCHAR code UK
        VARCHAR name
    }
```

---

## 六、UI 设计（认证相关页面）

详细规范见 [UI设计-plan.md](./UI设计-plan.md) 4.1 节，本章节列出模块实现约束：

- **登录页**：保持现有视觉与表单字段；验证码图片点击/刷新按钮可刷新；提交中按钮显示“登录中…”并禁用；错误提示区显示后端业务 `message`；登录成功后短暂显示“正在加载用户信息…”并加载 `UserMe` 后跳转。
- **AuthGuard 加载态**：有 token 刷新页面时显示轻量加载占位（不显示登录页闪屏）。
- **退出登录**：DashboardLayout 底部用户菜单点击“退出登录”后清理登录态并 `navigate('/login')`。
- **403 页面**：由授权模块计划负责，但 403 不清理登录态；401 由 `ApiClient` 统一跳转 `/login`。

---

## 七、文件结构（本模块变更清单）

| 操作 | 文件 | 内容 |
|------|------|------|
| Create | `src/core/permissions.py` | 内置角色/权限目录、默认角色权限、旧编码映射、`is_super_admin`、`get_user_permission_codes`、`has_permission` |
| Modify | `src/utils/jwt_utils.py` | `oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/api/v1/auth/login", auto_error=False)`；移除 token `print` 输出 |
| Modify | `src/core/deps.py` | `get_current_user` 接收 `token: str \| None`，缺 token 抛 `BizException(code=401, message="未登录或 token 已过期")`；移除 token `print` 输出 |
| Modify | `src/modules/auth/service.py` | 移除 `logger.info` 输出的明文 token（安全清理，不改变登录流程） |
| Modify | `src/modules/user/schema.py` | 新增 `RoleBriefRead`、`UserMeRead` |
| Modify | `src/modules/user/api.py` | `/users/me` 路由函数更名为 `get_me`，返回 `ResponseSchema[UserMeRead]`，聚合角色与权限 |
| Create | `test/test_permission_utils.py` | 权限聚合/通配/超管单元测试 |
| Create | `test/test_auth_me.py` | `/users/me` 接口与 401 场景测试 |
| Modify | `app/src/services/api/client.ts` | 新增 `ApiError`、`clearAuthAndRedirectToLogin()`，业务码 401/403/其他处理 |
| Modify | `app/src/services/api/auth.ts` | 新增 `RoleBrief`、`UserMe` 类型与 `getCurrentUser()` |
| Modify | `app/src/services/mock/auth.ts` | 新增 mock `getCurrentUser()` |
| Modify | `app/src/services/api/system.ts` | 统一 `apiSystemService.getCurrentUser()` 返回类型为 `UserMe`（复用 `api/auth.ts` 类型），避免与 `authService.getCurrentUser()` 类型分叉 |
| Create | `app/src/lib/permissions.ts` | `hasPermissionCode` 前端匹配函数与 `BUILTIN_ROLE_CODES`、`BUILTIN_PERMISSION_CODES` 共享常量（供授权/UI 计划识别内置角色/权限） |
| Create | `app/src/contexts/AuthContext.tsx` | `AuthProvider`、`useAuth` 登录态/权限状态 |
| Create | `app/src/hooks/usePermission.ts` | `usePermission()` hook |
| Modify | `app/src/components/AuthGuard.tsx` | 接入 AuthContext，处理 loading/401 跳转/其他错误重试 |
| Modify | `app/src/main.tsx` | `AuthProvider` 包裹 `<App />` |
| Modify | `app/src/pages/Login.tsx` | 登录后拉取 `UserMe`，处理加载与错误 |

> 说明：授权模块计划将消费本模块产出的 `src/core/permissions.py`、`UserMe`、`AuthContext`、`usePermission`、`ApiError`；本模块实施先于授权模块。

---

## 八、任务分解

### Task 1: 权限核心常量与匹配工具

**Files:**
- Create: `src/core/permissions.py`
- Test: `test/test_permission_utils.py`

**Interfaces:**
- Consumes: `src/modules/user/model.py:User`、`src/modules/role/model.py:Role`、`src/modules/permission/model.py:Permission`
- Produces:
  - 常量：`ADMIN_ROLE_CODE`、`BUILTIN_ROLE_CODES`、`BUILTIN_ROLES`、`BUILTIN_PERMISSIONS`、`BUILTIN_PERMISSION_CODES`、`DEFAULT_ROLE_PERMISSIONS`、`LEGACY_PERMISSION_MAP`
  - 函数：`is_super_admin(user: User) -> bool`、`get_user_permission_codes(user: User) -> list[str]`、`has_permission(permission_codes: Iterable[str], required_code: str) -> bool`

- [ ] **Step 1: 编写权限工具单元测试**

`test/test_permission_utils.py` 包含以下测试函数与断言：
- `test_has_permission_exact`：`has_permission(["agent:read"], "agent:read") is True`；`has_permission(["agent:create"], "agent:read") is False`；
- `test_has_permission_wildcards`：`has_permission(["*"], "anything:go") is True`；`has_permission(["agent:*"], "agent:read") is True`；`has_permission(["agent:*"], "agent:publish") is True`；`has_permission(["agent:*"], "agentX:read") is False`；`has_permission(["agent:*"], "model:read") is False`；
- `test_get_user_permission_codes_union_sorted`：构造含两个角色、权限集合有重叠的 `User`，断言返回去重升序列表，如 `["agent:read", "model:read"]`；
- `test_get_user_permission_codes_superuser`：`is_superuser=True` 返回 `["*"]`；`is_superuser=False` 且角色 `code="admin"` 返回 `["*"]`；
- `test_builtin_catalog_integrity`：`len(BUILTIN_PERMISSIONS) == 50`；所有 code 符合格式 `模块:操作`（小写字母/下划线 + 冒号 + 小写字母/下划线）；`BUILTIN_PERMISSION_CODES` 与 `DEFAULT_ROLE_PERMISSIONS["admin"]` 集合相等；`operator` 不含 `user:`/`role:`/`permission:`/`api_key:`/`audit:`/`alert:`/`setting:` 前缀权限；`viewer` 全部以 `:read` 结尾或等于 `assistant:use`；`LEGACY_PERMISSION_MAP` 覆盖 PRD 3.3.3 全部旧编码。

- [ ] **Step 2: 运行测试确认失败**

Run: `pytest test/test_permission_utils.py -v`
Expected: FAIL，提示 `ModuleNotFoundError: No module named 'src.core.permissions'`（或函数未定义）。

- [ ] **Step 3: 实现 `src/core/permissions.py`**

按第四章 4.1 节与 PRD 3.2.3 / 3.3.1 / 3.3.3 写入常量与 3 个函数；不引入新依赖，不在模块内发起数据库查询。

- [ ] **Step 4: 运行测试确认通过**

Run: `pytest test/test_permission_utils.py -v`
Expected: 全部 PASS。

- [ ] **Step 5: 提交（实施阶段执行）**

按项目提交规范由用户指定信息后提交 `src/core/permissions.py`、`test/test_permission_utils.py`。

### Task 2: 扩展 `/api/v1/users/me` 返回角色与权限

**Files:**
- Modify: `src/utils/jwt_utils.py`
- Modify: `src/core/deps.py`
- Modify: `src/modules/auth/service.py`
- Modify: `src/modules/user/schema.py`
- Modify: `src/modules/user/api.py`
- Test: `test/test_auth_me.py`

**Interfaces:**
- Consumes: `src/core/permissions.py:get_user_permission_codes(user: User) -> list[str]`；`src/core/deps.py:get_current_user`
- Produces: `RoleBriefRead`、`UserMeRead`；`GET /api/v1/users/me` 返回 `ResponseSchema[UserMeRead]`；未带 token 的 401 统一响应契约

- [ ] **Step 1: 编写 `/users/me` 与 401 测试**

`test/test_auth_me.py` 包含：
- `test_me_returns_roles_and_permissions`：使用 FastAPI 测试客户端 + 依赖覆盖提供普通用户（多角色权限并集）断言响应 `code == 200`，`data` 包含 `id/username/email/is_active/is_superuser`、`roles` 为 `[{id, code, name}]`、`permissions` 为排序去重列表；
- `test_me_superuser_returns_star`：`is_superuser=True` 用户断言 `data.permissions == ["*"]`，`data.is_superuser is True`；
- `test_missing_token_returns_business_401`：不覆盖 `get_current_user`，未携带 Authorization 头请求 `/api/v1/users/me`，断言 HTTP 状态码为 200 且响应 JSON `code == 401`、`message == "未登录或 token 已过期"`（验证 `auto_error=False` 契约生效）；
- `test_invalid_token_returns_business_401`：携带非法 token 请求 `/api/v1/users/me`，断言 HTTP 200 且 `code == 401`；
- `test_disabled_user_token_returns_business_401`：构造 `is_active=False` 用户/或覆盖依赖使 `get_current_user` 抛出 `BizException(code=401)`，断言业务码 401；
- `test_me_does_not_expose_password_hash`：断言响应 JSON 不含 `hashed_password` 字段。
> 测试夹具可使用 `httpx.AsyncClient(transport=ASGITransport(app=app))` 与 `app.dependency_overrides` 隔离数据库；不修改现有 `test_jwt.py`。

- [ ] **Step 2: 运行测试确认失败**

Run: `pytest test/test_auth_me.py -v`
Expected: FAIL，`UserMeRead` 未定义或未携带 token 返回 HTTP 401/`{"detail":...}` 而非统一业务码 401。

- [ ] **Step 3: 实现 401 契约、Schema 与接口**

- `src/utils/jwt_utils.py`：`oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/api/v1/auth/login", auto_error=False)`；移除 `encode_jwt`/`verify_jwt` 中打印 payload/token 的 `print`。
- `src/core/deps.py:get_current_user`：参数 `token: str | None = Depends(oauth2_scheme)`；`token` 为空或 `verify_jwt` 异常统一抛 `BizException(code=401, message="未登录或 token 已过期")`；移除 token 的 `print` 输出。
- `src/modules/auth/service.py`：移除 `logger.info(f"生成token: ...")`，避免日志输出明文 token（登录流程不变）。
- 在 `src/modules/user/schema.py` 新增 `RoleBriefRead`（`id/name/code` + `from_attributes=True`）与 `UserMeRead`（字段见 3.3 节）。
- 修改 `src/modules/user/api.py` 的 `/me` 路由：将路由函数名由 `get_current_user` 改为 `get_me`（避免遮蔽依赖 `get_current_user`），注入 `current_user: User = Depends(get_current_user)`，返回 `ResponseSchema(data=UserMeRead(id=..., username=..., email=..., is_active=..., is_superuser=..., roles=[RoleBriefRead.model_validate(r) for r in current_user.roles], permissions=get_user_permission_codes(current_user)))`。
- 保持路由顺序 `/me` 在 `/{user_id}` 之前（现有顺序已满足）。

- [ ] **Step 4: 运行测试确认通过**

Run: `pytest test/test_auth_me.py test/test_permission_utils.py -v`
Expected: 全部 PASS。

- [ ] **Step 5: 提交（实施阶段执行）**

按项目提交规范由用户指定信息后提交相关文件。

### Task 3: 前端 ApiClient 业务码处理与认证服务 `getCurrentUser`

**Files:**
- Modify: `app/src/services/api/client.ts`
- Modify: `app/src/services/api/auth.ts`
- Modify: `app/src/services/mock/auth.ts`
- Modify: `app/src/services/auth.ts`（如类型导出需要）
- Modify: `app/src/services/api/system.ts`（统一 `getCurrentUser()` 类型为 `UserMe`）
- Test: 手工/静态检查（前端暂无测试运行器）

**Interfaces:**
- Consumes: 后端 `GET /api/v1/users/me` 响应 `UserMeRead`
- Produces: `ApiError`、`clearAuthAndRedirectToLogin(): void`、`apiAuthService.getCurrentUser(): Promise<UserMe>`、`mockAuthService.getCurrentUser(): Promise<UserMe>`、`authService.getCurrentUser`

- [ ] **Step 1: 修改 `client.ts` 错误处理**

- 导出 `ApiError`（`code: number`）与 `clearAuthAndRedirectToLogin()`。
- `handleResponse` 先尝试解析 JSON（处理 401/业务码时需容错：无 JSON 响应体时使用状态码默认消息）。
- HTTP 401 或 `json.code === 401`：调用 `clearAuthAndRedirectToLogin()`；抛出 `ApiError(message, 401)`。
- `json.code === 403`：不清登录态，抛出 `ApiError(json.message || '无权限执行此操作', 403)`。
- 其他非 200/0 业务码：抛出 `ApiError(json.message || '请求失败', json.code)`。
- 保持 GET query 参数拼装、POST/PUT/DELETE 与 FormData 处理不变。

- [ ] **Step 2: 扩展认证服务**

- `api/auth.ts` 定义并导出 `RoleBrief`、`UserMe` 类型；新增 `getCurrentUser` 调用 `apiClient.get('/users/me')`（从 `./client` 导入 `apiClient`；避免循环依赖，`client.ts` 不反向导入 `auth.ts`）。
- `mock/auth.ts` 实现 `getCurrentUser` 返回与 `UserMe` 结构一致的超级管理员 mock（`permissions: ['*']`）。
- `services/auth.ts` 的 `authService` 通过现有 `USE_MOCK` 切换同时暴露 `getCurrentUser`、`logout`、`isLoggedIn`、`login`、`getCaptcha`。
- `apiAuthService.login` 仍使用 raw fetch；其错误消息保持后端 `message`，不触发 401 跳转。
- `api/system.ts`：将已存在的 `apiSystemService.getCurrentUser()` 返回类型统一为 `UserMe`（从 `./auth` 导入类型并以 `/users/me` 返回结构为准），避免与 `authService.getCurrentUser()` 类型分叉。

- [ ] **Step 3: 验证类型与手工行为**

- `npm.cmd run lint` 对本模块改动文件无新增 lint 错误。
- 手工验证：未登录访问 `GET /users/me` 返回业务码 401 时 `localStorage.access_token` 被清除且跳转 `/login`；在 `/login` 页面停留时不会刷新循环；业务码 403 时 token 仍保留且抛出 `ApiError.code === 403`。

### Task 4: 前端 AuthContext、usePermission 与 AuthGuard/Login 接入

**Files:**
- Create: `app/src/lib/permissions.ts`
- Create: `app/src/contexts/AuthContext.tsx`
- Create: `app/src/hooks/usePermission.ts`
- Modify: `app/src/components/AuthGuard.tsx`
- Modify: `app/src/main.tsx`
- Modify: `app/src/pages/Login.tsx`
- Modify: `app/src/layouts/DashboardLayout.tsx`（用户信息/退出登录部分，与授权模块计划合并实施时保持接口一致）

**Interfaces:**
- Consumes: `authService.getCurrentUser()`、`authService.logout()`、`tokenStorage`、`ApiError`
- Produces: `hasPermissionCode(permissions: string[], isSuperuser: boolean, requiredCode: string): boolean`；`AuthProvider`、`useAuth(): AuthContextValue`；`usePermission(): { hasPermission, isSuperuser, permissions }`；`AuthGuard` 接入 context

- [ ] **Step 1: 实现权限判定工具**

`app/src/lib/permissions.ts` 导出 `hasPermissionCode`：`isSuperuser` 或 `permissions.includes('*')` 为真；否则 `permissions.includes(requiredCode)` 或存在 `p` 以 `:*` 结尾且 `requiredCode.startsWith(p.slice(0, -1))`；与后端 `has_permission` 行为一致。

- [ ] **Step 2: 实现 AuthContext 与 usePermission**

按第四章 4.2 节定义实现 `AuthProvider`、`useAuth`、`usePermission`：
- `AuthProvider` 挂载时若 `tokenStorage.get()` 存在则 `useEffect` 调用 `refreshCurrentUser()`，否则 `loading=false`；
- `refreshCurrentUser` 捕获 `ApiError` 时按 `code` 区分：`401` 走 `clearAuth()` 返回 `null`（`ApiClient` 同时清 storage/跳转）；其他错误保留 token、设置 `error` 返回 `null`；成功时清空 `error`；
- `logout` 清 storage 并置 `user=null`；
- `usePermission` 返回 `hasPermission(code)`、`isSuperuser`、`permissions`；
- 在 `app/src/lib/permissions.ts` 同时导出 `BUILTIN_ROLE_CODES`（`admin`/`operator`/`viewer`）与 `BUILTIN_PERMISSION_CODES`（50 个内置权限编码，与 PRD 3.2.3 一致），供授权/UI 计划识别内置角色/权限使用。

- [ ] **Step 3: 接入 AuthGuard、main.tsx 与 Login**

- `app/src/main.tsx`：`<AuthProvider><App /></AuthProvider>`。
- `AuthGuard`：`loading` 时渲染加载占位；`!user && error` 时渲染“加载失败 + 重试”界面（点击调用 `refreshCurrentUser()`，不跳转登录）；`!user` 且无错误时 `<Navigate to="/login" .../>`；否则 children。
- `Login.tsx`：
  - 使用 `useAuth`；提交成功后 `const me = await refreshCurrentUser(); if (!me) { setError('登录成功但用户信息加载失败，请重试'); return; } navigate('/')`。
  - 使用 `useEffect`：`if (!loading && user) navigate('/', { replace: true })`；移除原来基于 `authService.isLoggedIn()` 的立即跳转逻辑。
  - 保留现有验证码加载、mock 验证码校验与错误展示。
- `DashboardLayout.tsx` 用户区读取 `useAuth().user` 显示用户名/角色，退出登录调用 `logout()` 后 `navigate('/login')`（详细菜单权限联动在授权模块实施）。

- [ ] **Step 4: 手工验证认证链路**

- 清空 localStorage 后访问 `/agents` → 跳转 `/login`。
- 登录 `admin/123456`（真实后端模式）→ 获取 `/users/me` 成功 → 进入 `/`；Network 中 `/users/me` 响应含 `roles`、`permissions: ["*"]`。
- 修改或删除 localStorage token 后刷新受保护页面 → 一次 `/users/me` 业务码 401（HTTP 200）→ 清理 token 并跳转 `/login`，无循环请求。
- 模拟后端临时不可用（如停止后端）后刷新页面 → 保留 token，显示加载失败与重试按钮；恢复后点击重试可进入页面。
- 运行 `npm.cmd run lint` 通过。

### Task 5: 认证模块验收与回归

**Files:**
- Read: `test/test_auth_me.py`、`test/test_permission_utils.py`、`src/modules/auth/`、`src/modules/captcha/`、`src/modules/user/`
- Modify: 无（验收步骤，发现问题回到对应 Task 修复）

**Interfaces:**
- Consumes: Task 1~4 的产出
- Produces: 认证模块验收记录（pytest 结果 + 手工验证结果）

- [ ] **Step 1: 运行后端认证相关全部测试**

Run: `pytest test/test_auth_me.py test/test_permission_utils.py test/test_jwt.py -v`
Expected: 全部 PASS。

- [ ] **Step 2: 手工回归登录与验证码**

验证：获取验证码成功显示图片；错误验证码/密码/禁用账号返回原业务码且停留在登录页提示；正确登录后跳转首页；退出登录后 token 清除。

- [ ] **Step 3: 前端 lint**

Run: `cd app && npm.cmd run lint`
Expected: 本模块新增/修改文件无 lint 错误（既有历史问题如实记录，不计入本模块新引入错误）。

---

## 九、验收标准汇总

1. `GET /api/v1/users/me` 返回 `UserMeRead`：`id/username/email/is_active/is_superuser/roles/permissions`；超级管理员 `permissions == ["*"]`；多角色普通用户权限为去重排序并集；响应不含 `hashed_password`。
2. 未携带 token / 非法 token / 过期 token / 禁用用户请求受保护接口统一返回 HTTP 200 + 业务码 401；前端 `ApiClient` 清理 token 并跳转 `/login`（已在 `/login` 时不循环刷新）；网络/5xx 保留 token 并显示重试。
3. 登录失败保持 10001/10002/10003/10004 语义，不误触发 401 跳转。
4. 前端刷新受保护页面时：`AuthGuard` 在 `AuthContext.loading` 期间显示占位，加载成功进入页面，401 失败跳转登录，网络/5xx 失败显示重试界面；无登录页闪屏/死循环。
5. 权限匹配工具通过单元测试：精确、`*`、`模块:*`、`agentX` 边界、admin 角色与 `is_superuser` 直通、内置 50 权限目录与角色映射校验。
6. 本模块实施不修改数据库表结构；`src/core/permissions.py` 接口与授权模块计划引用完全一致；`app/src/lib/permissions.ts` 导出 `BUILTIN_ROLE_CODES`/`BUILTIN_PERMISSION_CODES` 供授权模块前端使用。
7. 安全清理完成：`src/core/deps.py`、`src/modules/auth/service.py`、`src/utils/jwt_utils.py` 不再打印/记录明文 token。
