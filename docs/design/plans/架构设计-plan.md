# 架构设计 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 明确辰光Agent平台 V2 的总体技术架构、模块边界、接口约定、UI 原型体系与数据库设计总览，作为认证、授权、智能助手等模块实施计划的统一依据。

**Architecture:** 系统采用**前后端分离**架构（不是单体应用）。前端为 PC 端 React 单页应用（React 19 + TypeScript + Vite），不包含鸿蒙/Android/iOS 移动端，也不包含微信小程序；后端为 Python 3.13 + FastAPI + SQLAlchemy 2.0（异步）+ Pydantic v2 的 REST API 服务，统一 `/api/v1` 前缀；认证使用 JWT Bearer，授权通过 FastAPI 依赖注入在接口层执行；智能助手由后端代理调用平台已配置的大模型并以 SSE 流式返回。

**Tech Stack:** React 19 + TypeScript 5.9 + Vite 7 + React Router 7 + Tailwind CSS 4 + Shadcn/Radix UI；Python 3.13 + FastAPI + SQLAlchemy 2.0 async + Pydantic v2 + Alembic + SQLite（本地开发）/ MySQL（可选）+ fakeredis（本地）/ Redis + PyJWT + bcrypt + httpx（智能助手后续调用模型）。

**Spec:** [docs/prd/PROJECT_SPEC_V2.md](../../prd/PROJECT_SPEC_V2.md)

## Global Constraints

- 架构已确定：前后端分离，非单体应用；前端仅 PC 端 React 生态，**不做**鸿蒙、Android、iOS 移动端和微信小程序。
- 后端技术栈固定：Python + FastAPI + SQLAlchemy + Pydantic；遵循现有 `api.py / service.py / repository.py / model.py / schema.py` 分层。
- 响应统一使用 `ResponseSchema`：`{"code": 200, "message": "success", "data": ...}`；`BizException` 返回 HTTP 200 + 业务码 `code`。
- 业务码约定：未登录/token 失效/账号禁用 = `401`；已登录但无权限 = `403`（消息“无权限执行此操作”）；登录失败保持现有 10001/10002/10003/10004 语义。
- 权限编码统一 `模块:操作`（小写英文、冒号分隔）；权限校验每次请求从数据库计算，不写入 JWT；超级管理员（`is_superuser=true` 或 `admin` 角色）直通。
- UI 设计阶段使用**原型设计工具制作静态页面（HTML + CSS + JavaScript）**，与现有 `docs/ui/v1~v9` 静态原型保持同一视觉体系；原型仅作设计评审与前端实现依据，不引入移动端适配。
- 数据库设计必须同时包含**概念模型（类图）**与**物理模型（ER 模型）**；V2 MVP 不新增数据库表，沿用 `users / roles / permissions / user_roles / role_permissions`，智能助手只读依赖 `models / model_providers`。
- 本任务**只编写文档，不编写应用代码**；所有计划书存放于 `docs/design/plans/[模块名称]-plan.md`。
- 后端本地默认数据库为 `sqlite+aiosqlite:///./chenguang.db`，缓存为 fakeredis；所有数据迁移必须幂等、可重复执行，不破坏已有业务数据。

## Review Focus

1. **新增受保护接口未挂权限依赖**：任何人（包括只读角色）直接调用应返回业务码 403；公开白名单（`/health`、`/docs`、`/redoc`、`/openapi.json`、`/api/v1/captcha`、`POST /api/v1/auth/login`）和 `GET /api/v1/users/me`（仅登录）除外。由授权模块计划的接口权限矩阵测试覆盖。
2. **权限或角色变更后的旧状态**：用户被调整角色/权限后，下一次请求必须立即按新权限生效；前端刷新后必须重新拉取 `/api/v1/users/me`，不能信任本地缓存的旧权限。由认证与授权计划的测试/验收步骤覆盖。
3. **旧权限编码与种子数据反复同步**：已有数据库中的 `user:list`、`agent:*` 等旧编码按映射表迁移后清理；重复执行同步不得覆盖管理员对 `operator/viewer` 的权限调整，不得破坏自定义角色和 `zhangsan` 等已有用户。由数据库设计计划与授权计划的数据迁移测试覆盖。
4. **401/403 业务码与前端跳转耦合**：token 过期时前端必须清除登录态并跳转 `/login`，不能陷入刷新死循环；无权限时只提示“无权限执行此操作”，不能误清登录态。由认证计划的 `ApiClient` 与 `AuthContext` 测试/验收覆盖。
5. **智能助手模型凭据泄露与流式异常**：浏览器网络响应、前端状态和日志中不得出现供应商 `api_key`；无可用默认模型、上游超时、用户中止生成时必须给出可读错误且不崩溃。由智能助手模块计划的接口测试与验收步骤覆盖。

---

## 一、总体架构

### 1.1 架构总览

```mermaid
flowchart LR
    subgraph PC["PC 浏览器（仅 PC，无移动端/小程序）"]
        Browser["React 19 + TypeScript + Vite 前端<br/>React Router / Shadcn UI / Tailwind"]
        Proto["静态 UI 原型<br/>docs/ui/*.html（HTML+CSS+JS）"]
    end

    subgraph Backend["Python 3.13 后端（FastAPI）"]
        API["API 层<br/>/api/v1 路由 + Depends 鉴权/授权"]
        SVC["Service 层<br/>业务逻辑 + 权限保护 + LLM 适配"]
        REPO["Repository 层<br/>SQLAlchemy 2.0 async"]
        Core["core 基础设施<br/>config / deps / permissions / exceptions / base_*"]
        Infra["infra 基础设施<br/>database / redis_cache / minio_client"]
    end

    DB[("SQLite 本地 / MySQL 可选")]
    Cache[("fakeredis 本地 / Redis")]
    MinIO[("MinIO 知识库文件存储")]
    LLM["外部大模型服务<br/>OpenAI 兼容 / Anthropic（后续）"]

    Browser -->|"HTTP JSON + Bearer JWT"| API
    Proto -.->|"设计参考，不参与运行时"| Browser
    API --> SVC --> REPO --> DB
    API --> Core
    SVC --> Infra
    Infra --> Cache
    Infra --> MinIO
    SVC -.->|"智能助手 SSE 代理（后续）"| LLM
```

### 1.2 前后端分离边界

| 边界 | 前端（`app/`） | 后端（`src/`） |
|------|----------------|----------------|
| 职责 | 页面渲染、交互、路由、前端权限显隐、Token 保存、SSE 渲染 | 认证、授权、业务规则、数据持久化、权限兜底校验、模型调用代理 |
| 通信 | `fetch` 调用 `/api/v1/*`，`Authorization: Bearer <token>` | 统一 `ResponseSchema` 包装，`BizException` 业务码 |
| 状态 | `AuthContext` 保存当前用户/角色/权限；不保存敏感密钥 | 无状态 JWT；权限每次请求查库 |
| 静态原型 | `docs/ui/` HTML+CSS+JS 静态页仅供设计评审 | 不参与部署 |
| 运行 | Vite 开发服务器 `http://localhost:5173` | uvicorn `http://localhost:8080` |

### 1.3 前后端目录职责（沿用现有结构）

| 目录/文件 | 职责 | V2 变更影响 |
|-----------|------|-------------|
| `src/core/deps.py` | `get_db`、`get_current_user`、`PageParams`；新增 `require_permission` / `require_any_permission` | 授权模块核心 |
| `src/core/permissions.py`（新增） | 内置角色/权限目录、默认角色权限、旧编码映射、`has_permission`、`get_user_permission_codes`、`is_super_admin` | 认证与授权共享 |
| `src/core/exceptions.py` | `BizException` 与全局异常处理；新增内置角色/权限保护错误码常量 | 授权模块 |
| `src/modules/auth/`、`captcha/` | 登录、验证码 | 契约保持不变 |
| `src/modules/user/`、`role/`、`permission/` | RBAC 数据 CRUD；`/users/me` 扩展 `UserMeRead`；内置角色/权限保护 | 认证/授权模块 |
| `src/modules/provider/`、`model/`、`prompt/`、`knowledge/`、`tool/`、`agent/` | 既有业务模块；逐个接口挂权限依赖 | 授权模块 |
| `src/modules/assistant/`（后续新增） | 智能助手 API / Service / LLM 适配 | 智能助手模块（后续实现） |
| `src/main.py` | 应用工厂、CORS、路由注册、异常处理器；新增 assistant 路由注册（后续） | 智能助手模块 |
| `init_data.py`、`bootstrap_db.py` | 幂等种子数据、RBAC 同步与旧编码迁移 | 数据库/授权模块 |
| `app/src/contexts/AuthContext.tsx`（新增） | 登录态/用户/权限状态、刷新拉取 `/users/me`、登出清理 | 认证模块 |
| `app/src/hooks/usePermission.ts`（新增） | `hasPermission` 判定（精确、`*`、`模块:*`） | 授权模块 |
| `app/src/components/PermissionRoute.tsx`、`PermissionGate.tsx`（新增） | 路由守卫与按钮显隐 | 授权模块 |
| `app/src/components/AuthGuard.tsx` | 未登录跳转 `/login` | 认证/授权模块 |
| `app/src/pages/Forbidden.tsx`（新增） | `/403` 无权限页面 | 授权/UI 模块 |
| `app/src/layouts/DashboardLayout.tsx` | 菜单按权限过滤、系统管理分组按子项显示、显示当前用户/角色 | 授权/UI 模块 |
| `app/src/services/api/client.ts` | `ApiError`、`clearAuthAndRedirectToLogin`，按业务码 401/403 处理 | 认证模块（授权模块计划与原生 fetch 服务消费） |
| `app/src/services/auth.ts`、`api/auth.ts`、`mock/auth.ts` | 登录、验证码、新增 `getCurrentUser()` | 认证模块 |
| `app/src/pages/assistant/`（后续新增） | 智能助手聊天页面 | 智能助手模块（后续实现） |
| `docs/ui/v1~v9*.html`、新增 `v10/v11*.html` | HTML+CSS+JS 静态原型 | UI 设计阶段 |

### 1.4 模块划分与计划索引

| 计划文档 | 覆盖范围 | 依赖关系 |
|----------|----------|----------|
| [认证模块-plan.md](./认证模块-plan.md) | 权限核心常量与工具、`GET /users/me` 扩展、前端 AuthContext/AuthService、`ApiClient` 401/403、登录态保持 | 无（最先实施） |
| [授权模块-plan.md](./授权模块-plan.md) | `require_permission` 依赖、全部接口权限挂载、内置角色/权限保护、种子幂等同步与旧编码迁移、前端菜单/路由/按钮权限联动、403 页面、接口权限矩阵测试 | 依赖认证模块计划产出的 `permissions.py`、`UserMe`、`AuthContext`、`ApiError` |
| [智能助手模块-plan.md](./智能助手模块-plan.md) | `/assistant` 聊天页面、SSE 对话接口、默认模型读取与 LLM 适配层、`assistant:use` 权限、无持久化 MVP 边界（**后续实现**） | 依赖认证/授权模块计划；权限目录中已预留 `assistant:use` |
| [数据库设计-plan.md](./数据库设计-plan.md) | 概念模型类图、物理模型 ER 模型、表数据字典、索引约束、种子数据与旧编码迁移、一致性/回滚 | 全局设计依据 |
| [UI设计-plan.md](./UI设计-plan.md) | 设计系统与页面规范、权限可见性矩阵、403/智能助手新页面与系统管理页面改造、HTML+CSS+JS 静态原型规划 | 全局设计依据 |

### 1.5 关键调用链

#### 1.5.1 登录与当前用户加载（认证模块）

```mermaid
sequenceDiagram
    participant U as 用户
    participant FE as React 前端
    participant API as FastAPI
    participant DB as 数据库
    participant R as fakeredis/Redis
    U->>FE: 输入账号/密码/验证码
    FE->>API: POST /api/v1/auth/login
    API->>R: 校验并删除验证码
    API->>DB: 查询用户 + 校验 bcrypt 密码 + 更新 last_login
    API-->>FE: ResponseSchema{code:200, data:{access_token, token_type}}
    FE->>FE: tokenStorage.set(token)
    FE->>API: GET /api/v1/users/me (Bearer token)
    API->>DB: get_current_user + roles(lazy=selectin) + permissions
    API-->>FE: UserMeRead{id,username,email,is_active,is_superuser,roles,permissions}
    FE->>FE: AuthContext 保存用户/权限 → 跳转首页
```

#### 1.5.2 受保护接口权限校验（授权模块）

```mermaid
flowchart TD
    Req["请求 /api/v1/<module>/*"] --> Auth["Depends(get_current_user)<br/>校验 Bearer JWT → 查用户"]
    Auth -->|"无效/过期/禁用"| E401["BizException(code=401)"]
    Auth -->|"有效"| Check["Depends(require_permission(code))<br/>计算用户权限（每次查库）"]
    Check --> Super{"is_superuser 或 admin 角色?"}
    Super -->|"是"| Allow["放行到接口 Service"]
    Super -->|"否"| Match{"精确匹配 / * / 模块:*?"}
    Match -->|"命中"| Allow
    Match -->|"未命中"| E403["BizException(code=403)<br/>无权限执行此操作"]
```

#### 1.5.3 智能助手对话流（智能助手模块，后续实现）

```mermaid
sequenceDiagram
    participant FE as React /assistant 页面
    participant API as FastAPI /api/v1/assistant/chat
    participant DB as 数据库
    participant LLM as 大模型供应商
    FE->>API: POST messages（Bearer token，需 assistant:use）
    API->>DB: 查询 is_default=true 且 status=available 的模型 + 供应商
    alt 无可用默认模型
        API-->>FE: 业务码 60001 当前无可用模型
    else 有可用模型
        API->>LLM: 流式请求（OpenAI 兼容 / Anthropic）
        loop SSE 分块
            LLM-->>API: delta 文本
            API-->>FE: event: delta
        end
        API-->>FE: event: done
    end
```

### 1.6 接口与错误码契约

| 项目 | 约定 |
|------|------|
| API 前缀 | `/api/v1`；健康检查 `/health` 独立 |
| 响应包装 | `ResponseSchema[T] = {code: int, message: str, data: T \| null}` |
| 业务异常 | `BizException(code, message)` → HTTP 200 + 统一响应体；不改变现有异常处理器语义 |
| 401 | `BizException(code=401, message="未登录或 token 已过期" / "用户不存在" / "账号已被禁用")` |
| 403 | `BizException(code=403, message="无权限执行此操作")` |
| 登录失败 | 保持现有业务码 10001（验证码不存在/过期）/ 10002（验证码错误或用户不存在，沿用现状）/ 10003（密码错误）/ 10004（用户已被禁用） |
| 内置保护错误 | 30010 内置角色不可删除 / 30011 管理员角色权限不可修改 / 30012 内置权限不可删除 / 30013 权限编码格式不正确 |
| 智能助手（后续） | 60001 当前无可用模型 / 60002 模型调用失败 / 60003 请求消息不合法 / 60004 上下文超限；SSE 格式在智能助手计划定义 |
| 公开接口 | `GET /health`、`/docs`、`/redoc`、`/openapi.json`、`GET/POST /api/v1/captcha`、`POST /api/v1/auth/login` |
| 仅需登录 | `GET /api/v1/users/me` |
| 分页 | `PageParams(page, page_size, keyword)` → `PageResult(items, total, page, page_size)` |

### 1.7 安全与非功能约束

- 密码只存 bcrypt 哈希；不在日志、响应中返回 `hashed_password`、`api_key`。
- JWT 仅携带 `sub`（字符串用户 ID）、`username`、`email`、`iat`、`exp`（30 分钟）；不携带权限列表。
- 权限校验以后端为最终兜底；前端显隐仅改善体验，不作为安全边界。
- 后端权限计算复用 `User.roles` / `Role.permissions` 的 `lazy="selectin"` 关系，避免额外 N+1 查询；每次请求实时生效。
- 本地 SQLite 需注意外键级联：设计上依赖 `ON DELETE CASCADE`，实施时确认 SQLite 连接启用外键约束（`PRAGMA foreign_keys=ON`），服务层同时做删除保护（详见数据库设计计划）。
- 所有数据同步/迁移在单个事务中完成，失败回滚；不执行破坏性重建。
- 智能助手不向前端暴露供应商 API Key，模型调用只在后端进行。

### 1.8 UI 设计总览

- 设计体系沿用现有 `docs/ui/v9_system.html` 深色侧栏（`#0F172A`）+ 蓝色强调（`#2563EB`）+ 浅灰内容区（`#F1F5F9`）风格；`docs/design/ui/ChenguangAgentDesign.md`（当前未纳入版本库）仅参考其可访问性/交互原则，视觉令牌以 `v9_system.html` 为准，不采用其移动端建议（本项目仅 PC）。
- 静态原型统一使用**纯 HTML + CSS + 原生 JavaScript**（无构建步骤、无框架依赖），与现有 `docs/ui/v1~v9*.html` 并列存放，作为后续 React 页面实现的视觉/交互参考。
- 本阶段仅输出设计文档，不编写 HTML/CSS/JS 文件；原型的页面清单、布局、状态与文件规划见 [UI设计-plan.md](./UI设计-plan.md)。
- 仅 PC 布局（最小建议宽度 1280px，侧栏固定 240px），不做移动端、鸿蒙、小程序适配。

### 1.9 数据库设计总览

- V2 MVP **不新增表、不修改现有表结构**；RBAC 完全复用现有 5 张表：`users`、`roles`、`permissions`、`user_roles`、`role_permissions`。
- 智能助手 MVP 不持久化会话，只读 `models` 与 `model_providers` 获取默认模型及供应商配置。
- 数据层面主要变更是**种子数据与旧权限编码迁移**：内置 50 个权限、3 个内置角色（`admin/operator/viewer`）、3 个演示账号（`admin/operator/viewer`，密码 `123456`），旧编码按 PRD 3.3.3 映射表一次性迁移清理。
- 概念模型类图、物理模型 ER 图、字段字典、索引/外键与迁移步骤见 [数据库设计-plan.md](./数据库设计-plan.md)。

### 1.10 实施顺序与里程碑

| 阶段 | 内容 | 计划文档 | 完成标志 |
|------|------|----------|----------|
| M0 | 设计与计划评审 | 本计划 + UI/数据库/模块计划 | 两份独立评审通过、用户确认 |
| M1 | 权限核心与认证闭环 | 认证模块-plan.md | `/users/me` 返回权限；前端登录态/401 正常；权限工具测试通过 |
| M2 | 后端授权与数据同步 | 授权模块-plan.md | 全接口权限挂载；内置保护生效；迁移幂等通过 |
| M3 | 前端权限联动 | 授权模块-plan.md + UI 计划 | 三类账号菜单/路由/按钮行为符合矩阵；403 页面生效 |
| M4 | 全量回归与验收 | 授权模块-plan.md | pytest、lint、手工验收矩阵通过 |
| M5 | 智能助手（后续迭代） | 智能助手模块-plan.md | 后续实现时按该计划任务验收 |

---

## 二、任务分解（架构基线）

### Task 1: 确认架构基线与计划文档一致性

**Files:**
- Create: `docs/design/plans/架构设计-plan.md`（本文件）
- Create: `docs/design/plans/UI设计-plan.md`
- Create: `docs/design/plans/数据库设计-plan.md`
- Create: `docs/design/plans/认证模块-plan.md`
- Create: `docs/design/plans/授权模块-plan.md`
- Create: `docs/design/plans/智能助手模块-plan.md`
- Modify: 无（本阶段只写文档，不写应用代码）

**Interfaces:**
- Consumes: `docs/prd/PROJECT_SPEC_V2.md`
- Produces: 6 份设计/计划文档，互相引用路径与术语一致（角色、权限编码、错误码、文件路径、任务顺序）

- [ ] **Step 1: 核对 PRD 与计划覆盖关系**

对照 `docs/prd/PROJECT_SPEC_V2.md` 第 3~5 章逐条确认：认证、权限目录、接口映射、内置角色与演示账号、种子迁移、内置保护、前端联动、验收标准均有对应计划章节与任务。

- [ ] **Step 2: 核对跨计划命名一致性**

确认 6 份文档中以下名称完全一致：`UserMeRead`、`RoleBriefRead`、`get_user_permission_codes`、`has_permission`、`is_super_admin`、`require_permission`、`require_any_permission`、`sync_builtin_rbac`、`AuthContext`、`usePermission`、`PermissionRoute`、`PermissionGate`、`ApiError`、权限编码与错误码。

- [ ] **Step 3: 独立评审**

并行启动两个评审子智能体（AI-Review-Agent / My-Review-Agent）审查全部计划文档，修复阻塞问题后提交用户审阅。

- [ ] **Step 4: 通过 `rongchuang-review-commit-push` 流程提交并推送**

按项目级工作流执行：用户指定 commit 消息（若命令未附带则先询问）→ `git add docs/design/plans/` → `git commit -m "<用户指定消息>"` → `git push github master`。

---

## 三、计划自检清单

- [ ] 架构已明确为前后端分离，非单体；前端仅 PC React，不包含移动端与微信小程序。
- [ ] 技术栈与 PRD 一致：前端 React 生态；后端 Python + FastAPI + SQLAlchemy + Pydantic。
- [ ] UI 设计采用静态 HTML+CSS+JS 原型路线，已定义原型文件规划，且本阶段只输出文档。
- [ ] 数据库设计同时包含概念模型（Mermaid classDiagram）与物理模型（Mermaid erDiagram），并有字段级数据字典。
- [ ] 各模块计划均包含 Goal / Architecture / Tech Stack / Spec / Global Constraints / Review Focus / 文件清单 / 任务步骤 / 验收标准。
- [ ] 无应用代码文件产出；仅新增/修改 Markdown 文档。
- [ ] 所有计划引用 `docs/prd/PROJECT_SPEC_V2.md` 中的决策：B 方案授权、B 方案智能助手、内置保护、旧编码迁移、构建基线说明。
