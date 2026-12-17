# 授权模块（RBAC） Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 落地 RBAC 授权：统一权限校验依赖并挂载到全部受保护接口、保护内置角色/权限、实现幂等种子同步与旧编码迁移、完成前端路由/菜单/按钮权限联动与 403 页面，确保 `admin` / `operator` / `viewer` 三类账号行为符合 PRD V2。

**Architecture:** 后端在 `src/core/deps.py` 提供 `require_permission(code)` / `require_any_permission(*codes)` 依赖工厂，基于认证模块计划产出的 `src/core/permissions.py`（权限聚合与通配匹配）在每个受保护路由上声明所需权限；超级管理员（`is_superuser=true` 或 `admin` 角色）直通；无权限抛 `BizException(code=403, message="无权限执行此操作")`；角色/权限服务层增加内置角色/权限保护；`init_data.py:sync_builtin_rbac` 负责内置权限/角色/演示账号的幂等补齐与旧编码一次性迁移，`bootstrap_db.py` 在已有库升级路径调用。前端消费认证模块计划的 `AuthContext` / `usePermission` / `ApiError`，新增 `PermissionRoute` 路由守卫、`PermissionGate` 按钮显隐、`Forbidden` 403 页面与侧栏菜单过滤，并按本文档 4.3 节矩阵逐页改造操作按钮。

**Tech Stack:** FastAPI + SQLAlchemy 2.0 async + Pydantic v2 + SQLite/MySQL；React 19 + TypeScript + React Router 7 + Tailwind + Shadcn/Radix UI。

**Spec:** [docs/prd/PROJECT_SPEC_V2.md](../../prd/PROJECT_SPEC_V2.md)

## Global Constraints

- 响应统一 `ResponseSchema`；`BizException` 返回 HTTP 200 + 业务码 `code`；无权限业务码 `403`、消息固定“无权限执行此操作”；未登录/过期/禁用业务码 `401`（由 `get_current_user` 产生）。
- 权限编码统一 `模块:操作`；内置 50 个权限、3 个内置角色（`admin`/`operator`/`viewer`）、3 个演示账号（`admin`/`operator`/`viewer`，密码均为 `123456`）；内置目录与默认角色映射、旧编码映射统一来自 `src/core/permissions.py`（认证模块计划 Task 1 产出）。
- 权限校验每次请求实时从数据库读取（复用 `User.roles` / `Role.permissions` 的 `lazy="selectin"`），不把权限写入 JWT；角色/权限调整后下一次请求立即生效。
- 公开接口白名单：`GET /health`、`/docs`、`/redoc`、`/openapi.json`、`GET/POST /api/v1/captcha`、`POST /api/v1/auth/login`；`GET /api/v1/users/me` 仅需登录。除此之外 `/api/v1` 下所有接口**必须**挂载权限依赖，不得遗漏。
- 内置角色不可删除；`admin` 角色权限不可修改；内置权限不可删除；业务错误码：`30010` 内置角色不可删除、`30011` 管理员角色权限不可修改、`30012` 内置权限不可删除、`30013` 权限编码格式不正确。
- 旧编码迁移幂等：检测到旧编码时一次性迁移并清理；之后重复同步只补齐缺失的内置权限/角色/演示账号，不覆盖管理员对 `operator`/`viewer` 权限的调整，不删除用户数据（保留 `zhangsan` 等已有用户）。
- 仅前端 mock 的页面（对话日志、数据统计、API密钥、审计日志、告警规则、系统配置）本期只接入菜单/路由权限控制，不对接真实后端、不修复其历史 mock 类型错误；`npm run build` 既有历史 TypeScript 错误不作为本期验收条件。
- 前端无权限菜单/按钮不渲染；无权限路由重定向 `/403`；后端 403 显示 Toast“无权限执行此操作”，不清除登录态。
- 本阶段只写计划文档，不修改 Python/TypeScript 源码；实施任务按本文档顺序执行。

## Review Focus

1. **接口权限漏挂/绕过**：除公开白名单与 `GET /api/v1/users/me` 外，所有 `/api/v1` 路由必须命中 `require_permission`；未携带权限依赖的新接口在接口矩阵测试中应立即失败。
2. **超级管理员与通配匹配**：`is_superuser=true` 或拥有 `admin` 角色的用户必须放行全部受保护接口；普通用户精确权限与 `*`、`模块:*` 通配匹配行为正确，且 `agent:*` 不会被误判匹配 `agentX:read`。
3. **内置保护后端/前端一致**：删除内置角色返回 30010、修改 `admin` 角色权限返回 30011、删除内置权限返回 30012；前端对内置角色/权限隐藏删除入口、对 `admin` 角色隐藏权限编辑入口。
4. **旧编码迁移与幂等**：已有库（12 条旧权限、`operator` 旧授权、可能存在自定义角色引用 `agent:*`、用户 `zhangsan`）升级后旧编码清理、自定义角色获得等价新权限、`operator` 权限变为权威 25 项、`zhangsan` 用户保留；连续执行两次同步结果不变；管理员手动调整 `viewer` 权限后再同步不被覆盖。
5. **权限变更实时生效与自定义读取依赖**：给角色增删权限或调整用户角色后，用户下一次请求立即按新权限校验，无需重新登录；自定义角色仅有写权限时不能访问依赖的读取接口（如只有 `user:assign_role` 无 `role:read` 时打开分配角色对话框会被 403），内置角色默认已包含全部所需读取权限。

---

## 一、模块边界与设计依据

### 1.1 模块范围

| 范围 | 内容 |
|------|------|
| 后端授权执行 | `src/core/deps.py` 权限依赖工厂；全部业务 API 挂载权限 |
| 数据保护 | 角色/权限 Service 对内置角色/权限、`admin` 角色的删除/修改保护；权限编码格式校验 |
| 数据初始化与迁移 | `init_data.py:sync_builtin_rbac`、`--sync-rbac` CLI；`bootstrap_db.py` 集成；旧编码映射迁移 |
| 前端权限联动 | `PermissionRoute` / `PermissionGate` / `Forbidden` / `DashboardLayout` 菜单过滤 / 页面按钮权限化 / 角色权限弹窗分组增强 |
| 测试验收 | 权限依赖单元测试、接口权限矩阵测试、种子迁移幂等测试、三角色手工验收 |
| 不在本期 | 数据级权限、字段级权限、refresh token、仅前端 mock 页面功能对接、智能助手页面实现（后续按智能助手计划） |

### 1.2 依赖的既有产出（认证模块计划）

- `src/core/permissions.py`：`ADMIN_ROLE_CODE`、`BUILTIN_ROLE_CODES`、`BUILTIN_ROLES`、`BUILTIN_PERMISSIONS`、`BUILTIN_PERMISSION_CODES`、`DEFAULT_ROLE_PERMISSIONS`、`LEGACY_PERMISSION_MAP`、`is_super_admin(user)`、`get_user_permission_codes(user)`、`has_permission(codes, required_code)`。
- `app/src/contexts/AuthContext.tsx`：`AuthProvider`、`useAuth()`（`user/loading/isAuthenticated/permissions/isSuperuser/refreshCurrentUser/clearAuth/logout`）。
- `app/src/hooks/usePermission.ts`：`usePermission()` → `{ hasPermission(code), isSuperuser, permissions }`。
- `app/src/lib/permissions.ts`：`hasPermissionCode(permissions, isSuperuser, requiredCode)`；以及 `BUILTIN_ROLE_CODES`（`admin`/`operator`/`viewer`）与 `BUILTIN_PERMISSION_CODES`（50 个内置权限编码）共享常量，供前端识别内置角色/权限（显示“内置”徽标、隐藏删除/权限编辑入口）。
- `app/src/services/api/client.ts`：`ApiError { code }`；业务码 401 清登录态跳登录；403 抛 `ApiError` 不清登录态。

---

## 二、架构设计

### 2.1 后端授权执行

```mermaid
flowchart TD
    Req["HTTP 请求 /api/v1/*"] --> Dep["路由依赖：get_current_user + require_permission('code')"]
    Dep --> JWT{"JWT 有效且用户存在且 is_active?"}
    JWT -->|"否"| E401["BizException(code=401)"]
    JWT -->|"是"| Calc["get_user_permission_codes(user)<br/>（每次查库，角色/权限 selectin）"]
    Calc --> Super{"is_super_admin(user)?"}
    Super -->|"是"| Pass["放行到路由处理函数"]
    Super -->|"否"| Match{"has_permission(codes, 'code')<br/>精确 / * / 模块:*"}
    Match -->|"命中"| Pass
    Match -->|"否"| E403["BizException(code=403, message='无权限执行此操作')"]
```

### 2.2 后端权限依赖接口（`src/core/deps.py` 新增）

| 接口 | 签名 | 行为 |
|------|------|------|
| `require_permission` | `(code: str) -> Callable[..., Awaitable[User]]` | 返回 FastAPI 依赖函数；内部 `current_user: User = Depends(get_current_user)`；计算权限集合后校验 `has_permission(..., code)`，通过返回 `current_user`，不足抛 `BizException(code=403, message="无权限执行此操作")`；返回值函数上设置属性 `required_permissions: frozenset[str] = frozenset({code})` 供矩阵测试识别 |
| `require_any_permission` | `(*codes: str) -> Callable[..., Awaitable[User]]` | 返回依赖函数；满足任一权限放行；设置 `required_permissions = frozenset(codes)` |

**挂载方式：** 同一路由组权限一致可用 `APIRouter(..., dependencies=[Depends(require_permission("..."))])` 或 `@router.get(..., dependencies=[Depends(require_permission("..."))])`；路由混合权限时逐接口挂载；需要当前用户对象的接口（如知识库上传文档已注入 `Depends(get_current_user)`）可保留原依赖并额外挂载权限依赖，或改为依赖返回的 `User`（二选一，不重复鉴权）。

### 2.3 前端权限联动架构

```mermaid
flowchart LR
    Login["登录/刷新"] --> Ctx["AuthContext（UserMe: roles + permissions）"]
    Ctx --> Hook["usePermission() → hasPermission(code)"]
    Hook --> Menu["DashboardLayout 菜单过滤"]
    Hook --> Route["PermissionRoute 路由守卫（无权限 → /403）"]
    Hook --> Gate["PermissionGate 按钮/操作显隐"]
    API[("后端接口")] -->|"业务码 403"| Client["ApiClient 抛 ApiError(403)"]
    Client --> Toast["页面 Toast：无权限执行此操作"]
    API -->|"业务码 401"| Client401["清 token 用户 → /login"]
```

### 2.4 前端通用组件接口

| 组件/文件 | 接口 | 行为 |
|-----------|------|------|
| `app/src/components/PermissionRoute.tsx` | `PermissionRoute({ permission: string; children: React.ReactNode })` | 读取 `useAuth()` 与 `usePermission()`：`loading` 时渲染加载占位（通常在外层 `AuthGuard` 已处理）；`hasPermission(permission)` 为真渲染 `children`；否则 `<Navigate to="/403" replace />` |
| `app/src/components/PermissionGate.tsx` | `PermissionGate({ permission: string; children: React.ReactNode; fallback?: React.ReactNode })` | `hasPermission(permission)` 为真渲染 `children`，否则渲染 `fallback ?? null` |
| `app/src/pages/Forbidden.tsx` | 默认导出 `Forbidden` 页面组件 | 在 `DashboardLayout` 内显示 403 图标/标题/说明、“返回首页”（`navigate('/')`）、“返回上一页”（`navigate(-1)`，无历史则 `/`） |
| `app/src/pages/system/Roles.tsx`/`Permissions.tsx`/`Users.tsx` | 使用 `usePermission()` / `PermissionGate` | 无权限按钮不渲染；内置角色/权限隐藏删除与 admin 权限编辑；权限弹窗按模块分组 |
| 业务页面（Agent/Model/Prompt/Knowledge/Tool） | 使用 `PermissionGate`/`hasPermission()` 包裹操作按钮 | 见 4.3 节按钮权限矩阵 |

---

## 三、权限目录与接口权限映射

### 3.1 权限目录（50 个，来源：PRD 3.2.3；实现常量位于 `src/core/permissions.py`）

| 模块 | 权限编码 | 中文名 |
|------|----------|--------|
| 智能助手 | `assistant:use` | 使用智能助手 |
| Agent管理 | `agent:read` / `agent:create` / `agent:update` / `agent:delete` / `agent:publish` | 查看/创建/编辑/删除/发布 Agent |
| 模型管理 | `model:read` / `model:create` / `model:update` / `model:delete` | 查看/创建/编辑/删除模型与供应商 |
| Prompt管理 | `prompt:read` / `prompt:create` / `prompt:update` / `prompt:delete` / `prompt:publish` | 查看/创建/编辑/删除/发布 Prompt |
| 知识库 | `knowledge:read` / `knowledge:create` / `knowledge:update` / `knowledge:delete` | 查看/创建/编辑（含文档与分段操作）/删除知识库 |
| 工具管理 | `tool:read` / `tool:create` / `tool:update` / `tool:delete` | 查看/创建/编辑（含启停与测试）/删除工具 |
| 对话日志 | `conversation:read` | 查看对话日志（预留） |
| 数据统计 | `analytics:read` | 查看数据统计（预留） |
| 用户管理 | `user:read` / `user:create` / `user:update`（预留）/ `user:delete` / `user:assign_role` | 查看/创建/修改/删除/分配角色 |
| 角色管理 | `role:read` / `role:create` / `role:update` / `role:delete` / `role:assign_permission` | 查看/创建/编辑/删除/分配权限 |
| 权限管理 | `permission:read` / `permission:create` / `permission:update` / `permission:delete` | 查看/创建/编辑/删除权限 |
| API密钥（预留） | `api_key:read` / `api_key:create` / `api_key:update` / `api_key:delete` | 查看/创建/编辑/删除 API 密钥 |
| 审计日志（预留） | `audit:read` | 查看审计日志 |
| 告警规则（预留） | `alert:read` / `alert:create` / `alert:update` / `alert:delete` | 查看/创建/编辑/删除告警规则 |
| 系统配置（预留） | `setting:read` / `setting:update` | 查看/修改系统配置 |

> 通配匹配仅用于运行时权限判断与兼容：用户权限包含 `*` 或 `模块:*` 时可命中该模块任意显式权限；内置角色落库使用显式编码（不使用通配编码）。

### 3.2 接口 → 权限映射（完整清单，实施时逐项挂载）

**公开接口与仅登录接口（不挂权限依赖）：**

| 接口 | 说明 |
|------|------|
| `GET /health`、`/docs`、`/redoc`、`/openapi.json` | 公开 |
| `GET /api/v1/captcha`、`POST /api/v1/captcha` | 公开 |
| `POST /api/v1/auth/login` | 公开 |
| `GET /api/v1/users/me` | 仅登录（`Depends(get_current_user)`） |

**RBAC 管理接口：**

| 方法 & 路径（前缀 `/api/v1`） | 所需权限 | 修改文件 |
|-------------------------------|----------|----------|
| `POST /users` | `user:create` | `src/modules/user/api.py` |
| `GET /users/search`、`GET /users`、`GET /users/{user_id}`、`GET /users/{user_id}/roles` | `user:read` | `src/modules/user/api.py` |
| `PUT /users/{user_id}/roles` | `user:assign_role` | `src/modules/user/api.py` |
| `DELETE /users/{user_id}` | `user:delete` | `src/modules/user/api.py` |
| `GET /roles/search`、`GET /roles/`、`GET /roles/{role_id}` | `role:read` | `src/modules/role/api.py` |
| `POST /roles` | `role:create` | `src/modules/role/api.py` |
| `PUT /roles/{role_id}` | `role:update` | `src/modules/role/api.py` |
| `DELETE /roles/{role_id}` | `role:delete` | `src/modules/role/api.py` |
| `PUT /roles/{role_id}/permissions` | `role:assign_permission` | `src/modules/role/api.py` |
| `GET /permissions/search`、`GET /permissions/`、`GET /permissions/{permission_id}` | `permission:read` | `src/modules/permission/api.py` |
| `POST /permissions` | `permission:create` | `src/modules/permission/api.py` |
| `PUT /permissions/{permission_id}` | `permission:update` | `src/modules/permission/api.py` |
| `DELETE /permissions/{permission_id}` | `permission:delete` | `src/modules/permission/api.py` |

**模型与供应商接口：**

| 方法 & 路径（前缀 `/api/v1`） | 所需权限 | 修改文件 |
|-------------------------------|----------|----------|
| `GET /providers`、`GET /providers/{provider_id}` | `model:read` | `src/modules/provider/api.py` |
| `POST /providers` | `model:create` | `src/modules/provider/api.py` |
| `PUT /providers/{provider_id}`、`POST /providers/{provider_id}/test` | `model:update` | `src/modules/provider/api.py` |
| `DELETE /providers/{provider_id}` | `model:delete` | `src/modules/provider/api.py` |
| `GET /models`、`GET /models/{model_id}` | `model:read` | `src/modules/model/api.py` |
| `POST /models` | `model:create` | `src/modules/model/api.py` |
| `PUT /models/{model_id}` | `model:update` | `src/modules/model/api.py` |
| `DELETE /models/{model_id}` | `model:delete` | `src/modules/model/api.py` |

**Prompt 接口：**

| 方法 & 路径（前缀 `/api/v1`） | 所需权限 | 修改文件 |
|-------------------------------|----------|----------|
| `GET /prompts`、`GET /prompts/{prompt_id}`、`GET /prompts/{prompt_id}/versions` | `prompt:read` | `src/modules/prompt/api.py` |
| `POST /prompts` | `prompt:create` | `src/modules/prompt/api.py` |
| `PUT /prompts/{prompt_id}` | `prompt:update` | `src/modules/prompt/api.py` |
| `DELETE /prompts/{prompt_id}` | `prompt:delete` | `src/modules/prompt/api.py` |
| `POST /prompts/{prompt_id}/publish`、`POST /prompts/{prompt_id}/rollback` | `prompt:publish` | `src/modules/prompt/api.py` |

**知识库接口：**

| 方法 & 路径（前缀 `/api/v1`） | 所需权限 | 修改文件 |
|-------------------------------|----------|----------|
| `GET /knowledge-bases`、`GET /knowledge-bases/{kb_id}`、`GET /knowledge-bases/{kb_id}/documents`、`GET /knowledge-bases/{kb_id}/documents/{doc_id}/segments`、`GET /knowledge-bases/{kb_id}/segments`、`POST /knowledge-bases/{kb_id}/retrieval-test` | `knowledge:read` | `src/modules/knowledge/api.py` |
| `POST /knowledge-bases` | `knowledge:create` | `src/modules/knowledge/api.py` |
| `PUT /knowledge-bases/{kb_id}`、`PUT /knowledge-bases/{kb_id}/config`、`POST /knowledge-bases/{kb_id}/documents`、`DELETE /knowledge-bases/{kb_id}/documents/{doc_id}`、`POST /knowledge-bases/{kb_id}/documents/{doc_id}/retry`、`PUT /knowledge-bases/{kb_id}/segments/{seg_id}`、`DELETE /knowledge-bases/{kb_id}/segments/{seg_id}` | `knowledge:update` | `src/modules/knowledge/api.py` |
| `DELETE /knowledge-bases/{kb_id}` | `knowledge:delete` | `src/modules/knowledge/api.py` |

**工具接口：**

| 方法 & 路径（前缀 `/api/v1`） | 所需权限 | 修改文件 |
|-------------------------------|----------|----------|
| `GET /tools`、`GET /tools/{tool_id}` | `tool:read` | `src/modules/tool/api.py` |
| `POST /tools` | `tool:create` | `src/modules/tool/api.py` |
| `PUT /tools/{tool_id}`、`POST /tools/{tool_id}/enable`、`POST /tools/{tool_id}/disable`、`POST /tools/{tool_id}/test` | `tool:update` | `src/modules/tool/api.py` |
| `DELETE /tools/{tool_id}` | `tool:delete` | `src/modules/tool/api.py` |

**Agent 接口：**

| 方法 & 路径（前缀 `/api/v1`） | 所需权限 | 修改文件 |
|-------------------------------|----------|----------|
| `GET /agents`、`GET /agents/{agent_id}`、`GET /agents/{agent_id}/versions` | `agent:read` | `src/modules/agent/api.py` |
| `POST /agents` | `agent:create` | `src/modules/agent/api.py` |
| `PUT /agents/{agent_id}`、`POST /agents/{agent_id}/start`、`POST /agents/{agent_id}/stop` | `agent:update` | `src/modules/agent/api.py` |
| `DELETE /agents/{agent_id}` | `agent:delete` | `src/modules/agent/api.py` |
| `POST /agents/{agent_id}/publish`、`POST /agents/{agent_id}/rollback` | `agent:publish` | `src/modules/agent/api.py` |

**智能助手接口（后续实现）：** `POST /api/v1/assistant/chat`、`GET /api/v1/assistant/model` 及助手模块所有接口要求 `assistant:use`（由智能助手模块计划注册路由时挂载 `require_permission("assistant:use")`；实施时同步将 `GET /api/v1/assistant/model` 加入接口权限矩阵测试期望表）。

### 3.3 关联读取依赖（自定义角色须同时授予）

| 操作 | 需要同时具备的读取权限 |
|------|----------------------|
| 给用户分配角色（打开角色选择弹窗） | `user:assign_role` + `user:read` + `role:read` |
| 给角色分配权限（打开权限选择列表） | `role:assign_permission` + `role:read` + `permission:read` |
| 进入 Agent 创建/编辑页并保存（`/agents/create`、`/agents/:id/edit` 路由需 `agent:read`；加载可选模型列表需 `model:read`） | `agent:create` / `agent:update` + `agent:read` + `model:read` |
| 进入 Prompt/知识库/工具等创建/编辑页路由（按 PRD 3.4.2 子路由按所属模块 `模块:read` 控制） | `模块:create` / `模块:update` + `模块:read` |
| 知识库页面查看与检索测试 | `knowledge:read` |

> 内建角色已包含所有需要的读取权限；自定义角色按此表同时授予。权限校验按接口严格匹配，写权限不自动包含读权限。

---

## 四、角色、保护与数据初始化设计

### 4.1 内置角色与权限（与数据库计划一致）

| 角色 | 权限范围 | 说明 |
|------|----------|------|
| `admin` | 全部 50 个内置权限 + 超管直通 | 不可删除、不可修改权限；创建后 `code` 不可改 |
| `operator` | `agent`5 + `model`4 + `prompt`5 + `knowledge`4 + `tool`4 + `conversation:read` + `analytics:read` + `assistant:use`（25 项） | 无任何系统管理权限；权限可由管理员调整，后续同步不覆盖 |
| `viewer` | `agent:read`、`model:read`、`prompt:read`、`knowledge:read`、`tool:read`、`conversation:read`、`analytics:read`、`assistant:use`（8 项） | 只读；权限可由管理员调整，后续同步不覆盖 |

演示账号：`admin/123456`（管理员）、`operator/123456`（运营人员）、`viewer/123456`（只读访客）。

### 4.2 内置保护规则与错误码

| 场景 | 位置 | 行为 |
|------|------|------|
| 删除内置角色（`admin/operator/viewer`） | `src/modules/role/service.py:delete_role` | 先查询角色；内置角色抛 `BizException(code=30010, message="内置角色不可删除")`；角色不存在抛 `BizException(code=404, message="角色不存在")`；自定义角色按现有逻辑删除 |
| 修改 `admin` 角色权限 | `src/modules/role/service.py:assign_permissions` | 角色 `code == ADMIN_ROLE_CODE` 抛 `BizException(code=30011, message="管理员角色权限不可修改")` |
| `operator`/`viewer` 修改权限 | `assign_permissions` | 允许管理员调整；结果立即生效 |
| 删除内置权限 | `src/modules/permission/service.py:delete_permission` | 先 `get_permission`（不存在抛 40003 现有逻辑）；`code in BUILTIN_PERMISSION_CODES` 抛 `BizException(code=30012, message="内置权限不可删除")` |
| 创建/自定义权限编码格式非法 | `src/modules/permission/service.py:create_permission` | 校验编码匹配“模块名:（`*` 或操作名）”格式（允许 `模块:*` 通配，拒绝非法格式），不匹配抛 `BizException(code=30013, message="权限编码格式不正确")`；重复编码保持现有 30001 |

**权限编码格式校验正则（完整，实施以此为准）：** 合法编码满足 `^[a-z][a-z0-9_]*:(\*|[a-z][a-z0-9_]*)$`（只允许一个冒号；模块名与操作名均小写字母开头、只能包含小写字母/数字/下划线；操作名允许单个 `*` 表示通配）。非法示例：`Agent:read`、`agent:Read`、`agent:`、`agent:foo:bar`、`agent-read`。

**现有代码衔接说明：** 现有 `src/modules/role/service.py` 中 `get_role`/`create_role`/`update_role`/`assign_permissions` 使用 `BizException(f"角色 ... 不存在")` 把字符串传给 `code` 位置参数；Task 4 实施时需统一改为关键字参数 `BizException(code=404, message="角色不存在")`（或直接查询角色并抛规范异常），否则服务层返回的业务码不符合约定。

**前端内置角色/权限识别：** 前端从 `app/src/lib/permissions.ts` 导入 `BUILTIN_ROLE_CODES`（`admin`/`operator`/`viewer`）与 `BUILTIN_PERMISSION_CODES`（50 个内置权限编码，与 PRD 3.2.3 一致），以此判断列表项是否显示“内置”徽标、隐藏删除按钮及 `admin` 角色的权限编辑入口；不修改后端 `RoleRead`/`PermissionRead` 契约。

错误码常量统一放入 `src/core/exceptions.py`：
`ERR_BUILTIN_ROLE_DELETE = 30010`、`ERR_ADMIN_ROLE_MODIFY = 30011`、`ERR_BUILTIN_PERMISSION_DELETE = 30012`、`ERR_INVALID_PERMISSION_CODE = 30013`（消息文本见上表）。

### 4.3 种子同步与旧编码迁移

**接口契约：**

| 名称 | 签名/位置 | 说明 |
|------|-----------|------|
| `sync_builtin_rbac` | `async def sync_builtin_rbac(db: AsyncSession) -> None`（`init_data.py`） | 幂等同步内置权限、角色、演示账号与旧编码迁移（算法见 [数据库设计-plan.md](./数据库设计-plan.md) 5.3 节） |
| CLI | `python init_data.py --sync-rbac` | 仅执行 `sync_builtin_rbac` 并提交事务，不执行业务演示数据种子；正常 `python init_data.py` 全量初始化也包含同步结果 |
| `bootstrap_db.py` 集成 | `main()` 中已有库升级成功（`alembic upgrade head` 返回码 0）及缺 `alembic_version` 但有数据并 `stamp head` 之后，调用 `run("init_data.py", "--sync-rbac")`；失败时记录错误并返回非零退出码 | 失败不走自动重建（避免误删数据） |

**迁移算法要点（与数据库设计计划 5.3 完全一致）：**
1. 按 `BUILTIN_PERMISSIONS` 补齐缺失权限；已存在权限不覆盖管理员修改的 `name`/`description`，仅在字段为空时补齐；
2. 确保 `admin/operator/viewer` 角色存在（缺失创建，不覆盖已有名称/描述）；
3. 若存在 `LEGACY_PERMISSION_MAP` 中定义的“旧编码”（`code` 属于映射键且不在 `BUILTIN_PERMISSION_CODES` 中）且该旧权限记录仍被内置 `admin` 角色持有，则判定为旧版本升级场景：对所有引用旧编码的角色（含自定义角色）按映射表授予等价新权限 → 将内置角色权限重置为 `DEFAULT_ROLE_PERMISSIONS` → 删除旧权限及其剩余 `role_permissions` 关联；由于 `admin` 角色权限不可修改且迁移后旧权限被清理，该条件仅首次升级命中，不会因管理员新建 `agent:*` 等自定义权限而误触发；
4. 否则（无旧编码被 `admin` 角色持有）：只补齐缺失，不重置内置角色权限（保护管理员调整结果）；
5. 补齐缺失的演示账号 `operator`/`viewer`（及 `admin`），密码 `123456` bcrypt；已存在不改密码/角色；
6. 单事务执行，异常回滚；重复执行幂等。

---

## 五、前端权限联动设计

### 5.1 菜单与路由守卫映射

**`app/src/App.tsx` 路由包裹（建议为每个受保护路由外层包 `<PermissionRoute permission="...">`）：**

| 路由 | 外层权限 |
|------|----------|
| `index`（`/`）、`profile`、`settings`、`403` | 不加 `PermissionRoute`（`AuthGuard` 登录即可；`403` 路由 path="403"） |
| `agents`、`agents/create`、`agents/:id`、`agents/:id/edit`、`agents/:id/test`、`agents/:id/versions`、`agents/:id/monitor` | `agent:read` |
| `models`、`models/create`、`models/:id/edit`、`models/:id/test`、`models/providers` | `model:read` |
| `prompts`、`prompts/create`、`prompts/:id/edit`、`prompts/:id/versions` | `prompt:read` |
| `knowledge`、`knowledge/create`、`knowledge/:id`、`knowledge/:id/documents`、`knowledge/:id/segments`、`knowledge/:id/test` | `knowledge:read` |
| `tools`、`tools/create`、`tools/:id` | `tool:read` |
| `conversations`、`conversations/:id` | `conversation:read` |
| `analytics`、`analytics/costs`、`analytics/evaluation` | `analytics:read` |
| `system/users` | `user:read` |
| `system/roles` | `role:read` |
| `system/permissions` | `permission:read` |
| `system/api-keys` | `api_key:read` |
| `system/audit` | `audit:read` |
| `system/alerts` | `alert:read` |
| `system/settings` | `setting:read` |
| `assistant`（后续新增） | `assistant:use`（由智能助手计划添加路由；本期不在 App.tsx 中预留未实现页面） |

**`DashboardLayout.tsx` 菜单：**
- `menuItems` 每项增加 `permission?: string`；工作台无权限要求；Agent/模型/Prompt/知识库/工具/对话日志/数据统计使用上表对应权限；智能助手菜单在助手模块实现时加入（权限 `assistant:use`）。
- `systemMenuItems` 每项增加对应权限；渲染前过滤无权限项；过滤后为空时整个“系统管理”分组（含展开面板/箭头）不渲染。
- 底部用户区使用 `useAuth().user` 显示用户名与角色名称；退出登录调用 `useAuth().logout()` 后跳转 `/login`。

### 5.2 403 页面与错误处理

- 在 `app/src/App.tsx` 的 `DashboardLayout` 路由内增加 `<Route path="403" element={<Forbidden />} />`。
- `PermissionRoute` 无权限时 `<Navigate to="/403" replace />`。
- 页面操作捕获 `ApiError`：`error.code === 403` → Toast“无权限执行此操作”；401 由 `ApiClient` 统一处理跳转 `/login`。
- 403 页面视觉规范见 [UI设计-plan.md](./UI设计-plan.md) 3.1 节。

### 5.3 页面按钮权限化清单

统一使用 `usePermission().hasPermission` 或 `<PermissionGate permission="...">`；无权限不渲染按钮。逐页操作→权限映射（最终以 UI 计划 2.2 节一致）：

| 页面 | 操作按钮 → 权限 |
|------|------------------|
| `pages/agent/List.tsx` | 创建→`agent:create`；启停/编辑→`agent:update`；删除→`agent:delete` |
| `pages/agent/Detail.tsx` | 编辑/启停→`agent:update`；版本列表查看保持只读 |
| `pages/agent/Versions.tsx` | 发布/回滚→`agent:publish` |
| `pages/agent/Create.tsx` | 新建提交→`agent:create`；编辑提交→`agent:update` |
| `pages/model/List.tsx` | 新建→`model:create`；编辑/模型测试→`model:update`；删除→`model:delete` |
| `pages/model/Providers.tsx` | 新建→`model:create`；编辑/连接测试→`model:update`；删除→`model:delete` |
| `pages/model/Create.tsx`、`Test.tsx` | 保存（新建/编辑）→`model:create`/`model:update`；测试→`model:update` |
| `pages/prompt/List.tsx` | 创建→`prompt:create`；发布→`prompt:publish`；编辑→`prompt:update`；删除→`prompt:delete` |
| `pages/prompt/Create.tsx` | 保存/新建→`prompt:create` 或 `prompt:update`；发布→`prompt:publish` |
| `pages/prompt/Versions.tsx` | 回滚→`prompt:publish` |
| `pages/knowledge/List.tsx` | 创建→`knowledge:create`；删除→`knowledge:delete` |
| `pages/knowledge/Create.tsx` | 创建提交→`knowledge:create` |
| `pages/knowledge/Detail.tsx`、`Documents.tsx`、`Segments.tsx` | 配置保存、上传/删除/重试文档、分段编辑/删除→`knowledge:update`；删除知识库→`knowledge:delete` |
| `pages/tool/List.tsx` | 注册→`tool:create`；启停/编辑→`tool:update`；删除→`tool:delete` |
| `pages/tool/Detail.tsx` | 编辑/启停/测试→`tool:update`；删除→`tool:delete` |
| `pages/tool/Create.tsx` | 新建→`tool:create`；编辑→`tool:update` |
| `pages/system/Users.tsx` | 添加用户→`user:create`；分配角色→`user:assign_role`；删除→`user:delete` |
| `pages/system/Roles.tsx` | 创建→`role:create`；编辑→`role:update`；分配权限→`role:assign_permission`（`admin` 角色隐藏）；删除→`role:delete`（内置角色隐藏并在列表显示“内置”徽标） |
| `pages/system/Permissions.tsx` | 创建→`permission:create`；编辑→`permission:update`；删除→`permission:delete`（内置权限隐藏并显示“内置”徽标）；模块标签扩展全部模块；编码格式提示 |

**角色分配权限弹窗改造（`Roles.tsx`）：** 权限按 `code` 前缀模块分组显示中文模块名与数量，支持组级全选/取消；保留每项复选框+名称+编码；弹窗可滚动；保存后刷新列表。视觉规范见 [UI设计-plan.md](./UI设计-plan.md) 4.4 节。

---

## 六、文件结构（本模块变更清单）

| 操作 | 文件 | 内容 |
|------|------|------|
| Modify | `src/core/deps.py` | 新增 `require_permission`、`require_any_permission`（依赖工厂 + `required_permissions` 属性） |
| Modify | `src/infra/database.py` | SQLite 连接事件执行 `PRAGMA foreign_keys=ON`，保证关联表级联清理（Task 4） |
| Modify | `src/core/exceptions.py` | 新增 30010~30013 错误码常量 |
| Modify | `src/modules/user/api.py` | 挂 user:* 权限依赖（`/users/me` 保持仅登录） |
| Modify | `src/modules/role/api.py`、`role/service.py` | 挂 role:* 权限；内置角色删除保护、admin 角色权限保护 |
| Modify | `src/modules/permission/api.py`、`permission/service.py` | 挂 permission:* 权限；内置权限删除保护、编码格式校验 |
| Modify | `src/modules/provider/api.py`、`model/api.py`、`prompt/api.py`、`knowledge/api.py`、`tool/api.py`、`agent/api.py` | 按 3.2 节映射挂权限依赖 |
| Modify | `init_data.py` | `ROLE_DEFS`/`PERM_DEFS` 改用 `src/core/permissions.py` 常量；补齐演示账号；新增 `sync_builtin_rbac` 与 `--sync-rbac` 参数 |
| Modify | `bootstrap_db.py` | 已有库升级/stamp 路径调用 `init_data.py --sync-rbac` |
| Create | `test/test_permission_dependency.py` | 权限依赖单元测试 |
| Create | `test/test_rbac_endpoint_matrix.py` | 全接口权限映射矩阵测试（含 403 抽查） |
| Create | `test/test_rbac_protection.py` | 内置角色/权限保护与编码格式校验测试 |
| Create | `test/test_seed_sync.py` | 种子同步与旧编码迁移幂等测试 |
| Create | `app/src/components/PermissionRoute.tsx`、`PermissionGate.tsx` | 路由守卫、按钮显隐组件 |
| Create | `app/src/pages/Forbidden.tsx` | 403 页面 |
| Modify | `app/src/App.tsx` | 路由包裹 `PermissionRoute`、注册 `/403` |
| Modify | `app/src/layouts/DashboardLayout.tsx` | 菜单/系统管理分组权限过滤、用户区/退出登录接入 AuthContext |
| Modify | 业务页面与系统管理页面（见 5.3 节） | 按钮权限化、内置徽标、权限分组弹窗、模块标签扩展、403 Toast |

---

## 七、任务分解

### Task 1: 后端权限依赖 `require_permission` / `require_any_permission`

**Files:**
- Modify: `src/core/deps.py`
- Test: `test/test_permission_dependency.py`

**Interfaces:**
- Consumes: `src/core/permissions.py:has_permission`、`is_super_admin`、`get_user_permission_codes`；`src/core/deps.py:get_current_user`
- Produces:
  - `require_permission(code: str) -> Callable[..., Awaitable[User]]`（返回依赖函数带有 `required_permissions: frozenset[str]` 属性）
  - `require_any_permission(*codes: str) -> Callable[..., Awaitable[User]]`

- [ ] **Step 1: 编写权限依赖测试**

`test/test_permission_dependency.py`：
- `test_require_permission_denies_missing`：以无权限用户调用 `require_permission("agent:read")` 依赖，断言抛出 `BizException` 且 `code == 403`、`message == "无权限执行此操作"`；
- `test_require_permission_allows_exact_wildcard_and_superuser`：分别用 `permissions=["agent:read"]`、`["agent:*"]`、`["*"]`、`is_superuser=True`、角色 `code="admin"` 的用户调用，断言通过并返回用户对象；
- `test_require_any_permission_allows_any`：`require_any_permission("a:read","b:read")` 对仅含 `b:read` 的用户放行，对均不含的用户抛 403；
- `test_permission_dependency_metadata`：断言 `require_permission("agent:read")` 返回对象具有 `required_permissions == frozenset({"agent:read"})`；`require_any_permission("a:read","b:read")` 具有对应集合。

- [ ] **Step 2: 运行测试确认失败**

Run: `pytest test/test_permission_dependency.py -v`
Expected: FAIL（`require_permission` 未定义）。

- [ ] **Step 3: 实现依赖工厂**

在 `src/core/deps.py` 中实现 `require_permission` 与 `require_any_permission`（`functools.wraps` 或等价方式设置 `required_permissions` 属性）；内部使用 `Depends(get_current_user)`，超级管理员或 `has_permission` 命中放行，否则抛 `BizException(code=403, message="无权限执行此操作")`。

- [ ] **Step 4: 运行测试确认通过**

Run: `pytest test/test_permission_dependency.py -v`
Expected: 全部 PASS。

- [ ] **Step 5: 提交（实施阶段执行）**

由用户指定信息后提交 `src/core/deps.py`、`test/test_permission_dependency.py`。

### Task 2: 为 RBAC 管理接口挂载权限依赖

**Files:**
- Modify: `src/modules/user/api.py`、`src/modules/role/api.py`、`src/modules/permission/api.py`
- Test: `test/test_rbac_endpoint_matrix.py`（与 Task 3 共用矩阵测试，先覆盖 RBAC 部分）

**Interfaces:**
- Consumes: `src/core/deps.py:require_permission`
- Produces: 用户/角色/权限接口全部按 3.2 节映射受权限保护（`/users/me` 仅登录）

- [ ] **Step 1: 在 `test/test_rbac_endpoint_matrix.py` 建立接口→权限期望表**

测试数据 `EXPECTED_PERMISSIONS: list[tuple[str, str, str]]`（方法、路由模板、权限编码）按 3.2 节完整列出全部 `/api/v1` 受保护接口及公开/仅登录白名单；包含 `test_every_protected_route_has_expected_permission`：遍历 `app.routes` 中 `/api/v1` 路由，跳过白名单与 `/api/v1/users/me`，断言每个路由都能找到期望表中的权限码，且其依赖树中存在带对应 `required_permissions` 的依赖函数；断言不存在期望表之外未覆盖的 `/api/v1` 路由。

- [ ] **Step 2: 运行测试确认失败**

先仅实现 RBAC 路由后测试会因其他模块缺失而失败；此处先验证 RBAC 路由缺失权限时测试报告对应用例失败（可先只运行针对 RBAC 路由的子断言）。

- [ ] **Step 3: 挂载用户/角色/权限接口权限**

按 3.2 节表格逐接口添加 `dependencies=[Depends(require_permission("..."))]`（或路由组级统一依赖，混合权限时逐接口）；确认 `/users/me` 不挂权限依赖；保持路由声明顺序（`/search`、`/me` 在 `/{id}` 之前）。

- [ ] **Step 4: 抽查 RBAC 接口 403/200**

补充集成测试用例（对应真实/覆盖依赖的测试客户端）：无权限用户调用 `GET /api/v1/users/search` → 业务码 403；`user:read` 用户 → 200；`POST /api/v1/users` 无 `user:create` → 403；`DELETE /api/v1/roles/{id}` 无 `role:delete` → 403。

### Task 3: 为业务模块接口挂载权限依赖

**Files:**
- Modify: `src/modules/provider/api.py`、`src/modules/model/api.py`、`src/modules/prompt/api.py`、`src/modules/knowledge/api.py`、`src/modules/tool/api.py`、`src/modules/agent/api.py`
- Test: `test/test_rbac_endpoint_matrix.py`

**Interfaces:**
- Consumes: `src/core/deps.py:require_permission`；Task 2 的期望表
- Produces: 全部业务接口受权限保护，满足矩阵测试

- [ ] **Step 1: 按 3.2 节映射逐个路由挂载权限**

逐文件逐路由添加 `dependencies=[Depends(require_permission("..."))]`；注意：
- `knowledge/api.py` 上传文档接口现有 `user: User = Depends(get_current_user)` 保留用于记录上传人，同时挂载 `knowledge:update`；
- 列表/详情/版本/检索测试等只读接口用 `*:read`；
- 启停/启用/禁用/测试/编辑/配置/文档与分段操作用 `*:update`；
- 发布/回滚用 `*:publish`；删除用 `*:delete`。

- [ ] **Step 2: 运行接口矩阵测试确认全部通过**

Run: `pytest test/test_rbac_endpoint_matrix.py -v`
Expected: 全部路由命中期望权限依赖，无遗漏路由；抽查 403/200 用例通过。

- [ ] **Step 3: 提交（实施阶段执行）**

由用户指定信息后提交上述 API 文件与测试。

### Task 4: 内置角色/权限保护、权限编码校验与 SQLite 外键级联

**Files:**
- Modify: `src/core/exceptions.py`
- Modify: `src/infra/database.py`
- Modify: `src/modules/role/service.py`、`src/modules/permission/service.py`
- Test: `test/test_rbac_protection.py`

**Interfaces:**
- Consumes: `src/core/permissions.py:BUILTIN_ROLE_CODES`、`ADMIN_ROLE_CODE`、`BUILTIN_PERMISSION_CODES`；错误码常量 30010~30013；`src/infra/database.py:engine`
- Produces: `RoleService.delete_role` / `assign_permissions` 保护；`PermissionService.delete_permission` 保护；`PermissionService.create_permission` 编码格式校验；SQLite 外键约束启用

- [ ] **Step 1: 编写保护与级联测试**

`test/test_rbac_protection.py`（使用异步数据库会话或 mock repository，至少覆盖）：
- `test_delete_builtin_role_rejected`：删除 `admin`/`operator`/`viewer` 任一角色均抛 `BizException`，断言 `code == 30010`、`message == "内置角色不可删除"`，角色仍存在；
- `test_delete_custom_role_allowed_and_associations_cleaned`：创建自定义角色、分配权限并给用户绑定该角色后删除自定义角色成功，断言 `user_roles`、`role_permissions` 中无该 `role_id` 残留行；
- `test_delete_custom_permission_allowed_and_associations_cleaned`：删除自定义权限后 `role_permissions` 中无该 `permission_id` 残留行；
- `test_assign_permissions_to_admin_role_rejected`：对 `code=="admin"` 角色调用 `assign_permissions` 抛 `BizException`，`code == 30011`；对 `operator`/`viewer` 成功；
- `test_delete_builtin_permission_rejected`：删除 `agent:read` 等内置权限抛 `BizException(code=30012)`，权限仍存在；删除自定义权限成功；
- `test_create_permission_invalid_code_rejected`：`code` 为 `Agent-Read`、`agent`、`agent:`、`agent:Read`、`Agent:read`、`agent:foo:bar` 等非法格式抛 `BizException(code=30013)`；合法 `custom:read`、`custom:*` 通过；重复合法码抛现有 30001；
- `test_sqlite_foreign_keys_enabled`：对 SQLite 测试引擎连接执行 `PRAGMA foreign_keys` 查询返回 `1`（验证连接事件已启用外键）。

- [ ] **Step 2: 运行测试确认失败**

Run: `pytest test/test_rbac_protection.py -v`
Expected: FAIL（保护逻辑、外键 pragma 未实现）。

- [ ] **Step 3: 实现保护、校验与外键启用**

- `src/core/exceptions.py` 新增错误码常量；
- `src/infra/database.py`：使用 SQLAlchemy `event.listen(engine.sync_engine, "connect", ...)`，当连接方言为 `sqlite` 时执行 `PRAGMA foreign_keys=ON`（不影响 MySQL）；保持现有连接池配置不变；
- `RoleService.delete_role`：先查询角色（不存在抛 `BizException(code=404, message="角色不存在")`）；内置角色抛 `BizException(code=ERR_BUILTIN_ROLE_DELETE, message="内置角色不可删除")`；否则删除；
- 修正 `src/modules/role/service.py` 现有 `BizException("...")` 位置参数误用：`get_role`/`create_role`/`update_role`/`assign_permissions` 统一改为 `BizException(code=..., message=...)` 关键字参数（角色不存在为 404；角色已存在保持可读业务错误码如 `30001` 或沿用现有语义并在测试中固定）；
- `RoleService.assign_permissions`：取角色后若 `role.code == ADMIN_ROLE_CODE` 抛 `BizException(code=ERR_ADMIN_ROLE_MODIFY, message="管理员角色权限不可修改")`；
- `PermissionService.delete_permission`：改用 `get_permission` 获取对象；内置权限抛 `BizException(code=ERR_BUILTIN_PERMISSION_DELETE, message="内置权限不可删除")`；否则删除；
- `PermissionService.create_permission`：在重复检查前校验编码格式（完整正则 `^[a-z][a-z0-9_]*:(\*|[a-z][a-z0-9_]*)$`），非法抛 `BizException(code=ERR_INVALID_PERMISSION_CODE, message="权限编码格式不正确")`；
- 不改变 `RoleService`/`PermissionService` 现有其余方法的外部签名。

- [ ] **Step 4: 运行测试确认通过**

Run: `pytest test/test_rbac_protection.py -v`
Expected: 全部 PASS。

- [ ] **Step 5: 提交（实施阶段执行）**

由用户指定信息后提交相关文件。

### Task 5: 种子数据更新、幂等同步与旧编码迁移

**Files:**
- Modify: `init_data.py`
- Modify: `bootstrap_db.py`
- Test: `test/test_seed_sync.py`

**Interfaces:**
- Consumes: `src/core/permissions.py:BUILTIN_ROLES`、`BUILTIN_PERMISSIONS`、`DEFAULT_ROLE_PERMISSIONS`、`LEGACY_PERMISSION_MAP`、`BUILTIN_ROLE_CODES`
- Produces:
  - `init_data.py:async def sync_builtin_rbac(db: AsyncSession) -> None`
  - `python init_data.py --sync-rbac` 仅同步 RBAC 并提交
  - `bootstrap_db.py` 在已有库升级路径调用同步

- [ ] **Step 1: 编写种子同步与迁移测试**

`test/test_seed_sync.py` 至少覆盖（断言与 [数据库设计-plan.md](./数据库设计-plan.md) 7 节 Task 2 一致）：
- `test_seed_fresh_db_canonical`：全新临时 SQLite 库执行初始化后：角色为 `admin/operator/viewer`；权限为 50 个内置编码；`admin/operator/viewer` 三个演示账号存在且 bcrypt 校验 `123456` 通过；`operator` 25 项权限、`viewer` 8 项权限、`admin` 含全部 50 项；
- `test_legacy_migration_maps_and_cleans`：构造与当前本地库相同的旧数据（12 条旧编码、`admin`/`operator` 两角色、`operator` 拥有 `user:list/role:list/permission:list`、`admin` 与 `zhangsan` 两用户、自定义角色持有 `agent:*`），执行 `sync_builtin_rbac` 后：旧编码从 `permissions` 消失；自定义角色得到全部 5 个 `agent:*` 权限；`operator` 权限集合等于 `DEFAULT_ROLE_PERMISSIONS["operator"]`；`zhangsan` 仍存在且角色不变；`admin` 拥有全部内置权限；
- `test_sync_idempotent`：连续执行两次 `sync_builtin_rbac`，第二次后 `permissions/roles/users` 数量与关联表行数完全一致；
- `test_sync_does_not_overwrite_manual_role_changes`：无旧编码情况下，手动移除 `viewer` 的 `assistant:use` 后再次执行 `sync_builtin_rbac`，`viewer` 仍不含该权限（仅补齐缺失权限/角色/账号，不重置角色权限）；
- `test_sync_only_missing_accounts_created`：已存在 `operator` 且密码已修改时，同步不重置其密码/状态。

- [ ] **Step 2: 运行测试确认失败**

Run: `pytest test/test_seed_sync.py -v`
Expected: FAIL（`sync_builtin_rbac` 未实现/旧逻辑不符合）。

- [ ] **Step 3: 实现同步逻辑并更新种子**

- `init_data.py` 的 `ROLE_DEFS`、`PERM_DEFS` 改为引用 `permissions.py` 常量（含 `viewer`）；`seed_auth` 写入三内置角色、50 权限及对应权限映射、三个演示账号（幂等）；
- 实现 `sync_builtin_rbac(db)` 按数据库计划 5.3 节步骤（权限补齐/角色补齐/旧编码检测迁移/角色重置/清理旧编码/演示账号补齐/单事务）；
- `main()` 解析 `sys.argv` 中 `--sync-rbac`：仅打开会话执行 `sync_builtin_rbac` 并提交，打印同步摘要后退出；全量 `main()` 也调用同步；
- `bootstrap_db.py`：已有库升级成功与缺 `alembic_version` 但已有数据分支，`stamp head`/`upgrade head` 后调用 `run("init_data.py", "--sync-rbac")`；失败直接报错返回非零，不触发 `rebuild_from_backup()`。

- [ ] **Step 4: 运行测试与本地库副本验证**

- Run: `pytest test/test_seed_sync.py -v` → 全部 PASS；
- 验证以测试中使用**临时 SQLite 文件 + 独立 async engine/session** 直接调用 `sync_builtin_rbac(db)` 为准（`DATABASE_URL` 为硬编码相对路径，不支持环境变量覆盖，不得改动真实 `chenguang.db`）；如需命令行验证，先备份真实 `chenguang.db`，在临时目录副本上显式注入临时会话执行，核对旧编码清理、内置角色/权限/账号就绪、`zhangsan` 等数据保留；再次执行无变化。

- [ ] **Step 5: 提交（实施阶段执行）**

由用户指定信息后提交 `init_data.py`、`bootstrap_db.py`、`test/test_seed_sync.py`。

### Task 6: 前端路由守卫、403 页面与菜单过滤

**Files:**
- Create: `app/src/components/PermissionRoute.tsx`
- Create: `app/src/components/PermissionGate.tsx`
- Create: `app/src/pages/Forbidden.tsx`
- Modify: `app/src/App.tsx`
- Modify: `app/src/layouts/DashboardLayout.tsx`
- Test: 手工验收（前端暂无测试运行器）

**Interfaces:**
- Consumes: `app/src/contexts/AuthContext.tsx:useAuth`、`app/src/hooks/usePermission.ts:usePermission`、`app/src/components/AuthGuard.tsx`
- Produces: `PermissionRoute`、`PermissionGate`、`Forbidden` 页面、`/403` 路由、侧栏菜单过滤与用户区显示

- [ ] **Step 1: 实现权限组件与 403 页面**

按 2.4 节接口实现组件；`Forbidden.tsx` 按 UI 计划 3.1 节布局与文案实现（403 图标/标题/说明/返回首页/返回上一页）。

- [ ] **Step 2: 改造 `App.tsx` 路由**

按 5.1 节表格为路由包裹 `<PermissionRoute permission="...">`；在受保护布局内添加 `<Route path="403" element={<Forbidden />} />`；保持 `/login` 不变；不添加未实现的 `/assistant` 路由（待助手模块实现时加入）。

- [ ] **Step 3: 改造 `DashboardLayout.tsx` 菜单与用户区**

给菜单项/系统子菜单增加权限字段并按 `hasPermission` 过滤；系统管理分组无可见子项时隐藏（同时隐藏“系统设置”静态分组标题）；在 `getBreadcrumbs` 中增加 `/403` → “无权限”以及后续 `/assistant` → “智能助手”的路由标签映射；用户区展示 `useAuth().user` 的用户名/角色/邮箱（位于侧栏底部用户区，对应 PRD 3.4.1 用户信息区域）；退出登录调用 `useAuth().logout()` 后导航 `/login`。视觉与交互遵循 [UI设计-plan.md](./UI设计-plan.md) 4.2 节。

- [ ] **Step 4: 手工验证三种角色菜单与路由**

使用真实后端模式启动前端：
- `viewer/123456`：看不到系统管理分组；直接访问 `/system/users` → `/403`；访问 `/agents` 正常只读列表；
- `operator/123456`：看到业务菜单，看不到系统管理分组；直接访问 `/system/roles` → `/403`；
- `admin/123456`：看到全部菜单；`/403` 页面按钮跳转正常；`npm.cmd run lint` 通过（新增文件无错误）。

### Task 7: 前端按钮权限化与系统管理页面改造

**Files:**
- Modify: `app/src/pages/system/Users.tsx`、`Roles.tsx`、`Permissions.tsx`
- Modify: `app/src/pages/agent/List.tsx`、`Detail.tsx`、`Versions.tsx`、`Create.tsx`
- Modify: `app/src/pages/model/List.tsx`、`Providers.tsx`、`Create.tsx`、`Test.tsx`
- Modify: `app/src/pages/prompt/List.tsx`、`Create.tsx`、`Versions.tsx`
- Modify: `app/src/pages/knowledge/List.tsx`、`Create.tsx`、`Detail.tsx`、`Documents.tsx`、`Segments.tsx`
- Modify: `app/src/pages/tool/List.tsx`、`Detail.tsx`、`Create.tsx`
- Test: 手工验收（前端暂无测试运行器）

**Interfaces:**
- Consumes: `usePermission()`、`PermissionGate`、`ApiError`；后端权限映射与内置保护规则
- Produces: 全部操作按钮按 5.3 节矩阵显隐；系统管理页面内置徽标/分组弹窗/模块标签/403 Toast

- [ ] **Step 1: 改造系统管理三个页面**

- `Users.tsx`：按 5.3 节控制“添加用户/分配角色/删除”按钮显隐；弹窗保存捕获 `ApiError`（403 显示“无权限执行此操作”）；
- `Roles.tsx`：控制创建/编辑/分配权限/删除按钮；使用 `app/src/lib/permissions.ts` 的 `BUILTIN_ROLE_CODES` 判断内置角色，显示“内置”徽标并隐藏删除；`admin` 角色隐藏“分配权限”；分配权限弹窗按模块分组、中文模块名、组级全选/取消；保存失败展示错误消息；
- `Permissions.tsx`：控制创建/编辑/删除；使用 `app/src/lib/permissions.ts` 的 `BUILTIN_PERMISSION_CODES` 判断内置权限，显示“内置”徽标并隐藏删除；`getModuleTag`/`MODULE_COLORS` 覆盖全部 15 个模块；表单提示编码格式 `模块:操作`；创建/编辑错误展示后端 `message`。

- [ ] **Step 2: 改造业务页面操作按钮**

按 5.3 节表格逐页使用 `hasPermission`/`PermissionGate` 包裹按钮；无权限时不渲染；页面请求失败捕获 `ApiError` 并在 403 时显示 Toast“无权限执行此操作”；保留页面原有布局与 loading/空状态。

- [ ] **Step 3: 手工验证按钮可见性与 403 提示**

- `viewer` 登录：Agent/模型/Prompt/知识库/工具列表均无创建/编辑/删除/发布/启停按钮；进入详情页无写操作按钮；
- `operator` 登录：业务模块按钮完整可见可用；系统管理相关页面不可进入；
- `admin` 登录：全部按钮可见；角色/权限页内置项无删除按钮、`admin` 角色无分配权限入口；分配权限弹窗按模块分组且可组级勾选；
- 手工回收当前用户某权限后点击对应操作触发 403 → 页面显示 Toast 且仍保持登录态；
- `npm.cmd run lint` 通过（本任务改动文件无新增错误）。

### Task 8: 全量权限矩阵测试与三账号回归验收

**Files:**
- Test: `test/test_rbac_endpoint_matrix.py`、`test/test_rbac_protection.py`、`test/test_seed_sync.py`、`test/test_permission_dependency.py`（补充遗漏用例）
- Read: `docs/design/plans/授权模块-plan.md`、`docs/prd/PROJECT_SPEC_V2.md`

**Interfaces:**
- Consumes: Task 1~7 的产出
- Produces: 授权模块验收记录（pytest 结果、lint 结果、三角色手工验收结果）

- [ ] **Step 1: 运行后端授权相关全部测试**

Run: `pytest test/test_permission_utils.py test/test_permission_dependency.py test/test_auth_me.py test/test_rbac_protection.py test/test_seed_sync.py test/test_rbac_endpoint_matrix.py -v`
Expected: 全部 PASS。

- [ ] **Step 2: 验证权限实时生效**

使用临时测试或手工流程：修改某角色的权限（如给 `viewer` 增加 `agent:create`）后，该用户不重新登录、下一次请求即通过 `POST /api/v1/agents` 的权限校验；移除权限后下一次请求返回 403。

- [ ] **Step 3: 三账号前端手工验收**

按 UI 计划 2.1/2.2 节矩阵逐项核对 `admin` / `operator` / `viewer` 的菜单、按钮、URL 直达 `/403`、403 Toast；核对 401 仍由认证模块处理。

- [ ] **Step 4: 回归既有测试与 lint**

Run: `pytest`（现有全部用例通过）；`cd app && npm.cmd run lint` 通过。构建基线说明按 PRD 记录：`npm run build` 既有 mock 类型错误不属于本期验收条件。

---

## 八、验收标准汇总

1. **后端授权**：除公开白名单和 `GET /api/v1/users/me` 外，全部 `/api/v1` 接口已挂载 3.2 节对应权限依赖；无权限用户调用返回业务码 403；有权限/超管/admin 角色放行；接口矩阵测试通过。
2. **实时生效**：角色/权限/用户角色调整后下一次请求立即生效，无需重新登录。
3. **内置保护**：删除内置角色 → 30010；修改 `admin` 角色权限 → 30011；删除内置权限 → 30012；非法编码创建 → 30013；前端对应入口隐藏/禁用；SQLite 连接已执行 `PRAGMA foreign_keys=ON`，删除自定义角色/权限后无关联孤儿行。
4. **种子与迁移**：全新库含 3 内置角色、50 权限、3 演示账号；已有库迁移后旧编码清理、自定义角色等价权限保留、`zhangsan` 用户保留、`operator` 权限为权威 25 项；重复同步幂等且不覆盖管理员调整；`bootstrap_db.py` 已有库路径触发同步。
5. **前端联动**：`admin` / `operator` / `viewer` 菜单、路由、按钮行为符合 5.1/5.3 节与 UI 计划矩阵；无权限 URL 直达重定向 `/403`；后端 403 显示“无权限执行此操作”Toast 且不清登录态；仅 mock 页面只接入菜单/路由控制。
6. **回归**：现有 pytest 用例通过；前端 lint 通过；不修改数据库表结构、不引入新依赖。
