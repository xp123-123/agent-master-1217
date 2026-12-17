# 数据库设计 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 为 V2 的 RBAC（认证 + 授权）与智能助手规划提供完整的数据库设计：包含概念模型（类图）与物理模型（ER 模型）、字段数据字典、索引与约束、种子数据、旧权限编码迁移方案及数据一致性策略；明确 V2 MVP 不新增表结构。

**Architecture:** 沿用现有 SQLAlchemy 2.0 异步 ORM 模型与 `BaseModel` 约定（`id`、`created_at`、`updated_at`）。RBAC 使用 `users / roles / permissions / user_roles / role_permissions` 五张既有表；智能助手 MVP 不持久化会话，只读依赖 `models / model_providers`。V2 的数据库工作重点是**内置角色/权限种子数据初始化**与**旧权限编码的幂等迁移**，不涉及 DDL 迁移（无需新增 Alembic schema 变更）。本地开发使用 SQLite（`chenguang.db`），生产配置兼容 MySQL（通过 SQLAlchemy 类型变体）。

**Tech Stack:** SQLAlchemy 2.0 async + aiosqlite（本地）/ asyncmy（MySQL 可选）+ Alembic + SQLite/MySQL SQL 方言；初始化脚本 `init_data.py`、`bootstrap_db.py`。

**Spec:** [docs/prd/PROJECT_SPEC_V2.md](../../prd/PROJECT_SPEC_V2.md)

## Global Constraints

- V2 MVP **不新增数据库表、不修改现有表结构**；不生成新的 Alembic revision（复用的现有迁移版本为 `d858feccac09（知识库新增分段检索配置字段）`）。
- 所有表继承 `src/core/base_model.py:BaseModel`：`id` 为 `BigInteger` 主键自增（SQLite 使用 `Integer` 变体）；`created_at`、`updated_at` 由数据库默认 `CURRENT_TIMESTAMP`/`now()` 维护。
- 表名/字段名使用 snake_case；`users.username`、`users.email`、`roles.code`、`permissions.code`、`models.model_id` 具有唯一约束；关联表 `user_roles(user_id, role_id)`、`role_permissions(role_id, permission_id)` 使用复合主键防重复。
- 外键删除级联：`user_roles`、`role_permissions` 对主表 `ON DELETE CASCADE`；`models.provider_id → model_providers.id ON DELETE CASCADE`；删除行为需同时考虑 SQLite 外键开关与服务层保护。
- 权限编码统一 `模块:操作` 格式（小写，`snake_case` 操作）；内置权限共 50 个，内置角色 3 个（`admin`、`operator`、`viewer`）。
- 旧种子权限编码（`user:list`、`role:list`、`role:assign`、`permission:list`、`agent:*`、`model:*`、`prompt:*`、`knowledge:*`、`tool:*` 等）按 PRD 3.3.3 映射表迁移后清理；迁移必须**幂等、可重复执行、不破坏已有业务数据和自定义角色/用户**。
- 密码只存 bcrypt 哈希；任何接口响应与日志不得输出 `hashed_password`；`model_providers.api_key` 不得返回给浏览器。
- 不执行破坏性全库重建；已有数据库升级在事务中执行，失败回滚并保留原数据。
- 本任务只编写设计文档，不创建/修改 Python 模型、迁移脚本或数据库文件。

## Review Focus

1. **已有库中的自定义角色引用旧编码**：例如自定义角色持有 `agent:*`，迁移时必须按映射表转为 5 个显式 `agent:*` 新权限后再清理旧权限记录，不能丢失权限或留下悬挂关联；内置角色按权威映射重置。
2. **重复执行同步不覆盖管理员调整**：`operator`/`viewer` 权限被管理员修改后，再次执行 `sync_builtin_rbac` 不得把权限重置为初始值，也不得产生重复权限/角色/账号。
3. **已有用户数据保留**：当前本地库存在 `admin` 与 `zhangsan`（运营人员）等用户；迁移不得删除用户、重置已有账号密码或改动用户角色分配（`zhangsan` 保留 `operator` 角色，`admin` 保持超级管理员）。
4. **SQLite 外键级联与删除保护**：SQLite 默认不启用外键约束，删除角色/权限/用户时若未开启会留下孤儿关联（并可能因 SQLite rowid 复用造成越权）；实施时必须在 `src/infra/database.py` 对连接执行 `PRAGMA foreign_keys=ON`（归属授权模块 Task 4），并测试删除自定义角色/权限后关联表无残留行；同时内置角色/权限删除必须在服务层被拒绝（30010/30012）。
5. **默认模型配置缺失与多默认模型**：智能助手读取 `models.is_default=true AND status='available'`；无默认模型或存在多个默认时应按统一规则处理（当前模型服务创建默认模型时会取消旧默认，设计上保证至多一个默认；助手查询需处理 0 个/多个场景并返回业务错误 60001）。

---

## 一、概念模型（类图）

### 1.1 RBAC 与智能助手依赖的核心概念模型

```mermaid
classDiagram
    direction LR

    class User {
        +BigInt id
        +String username
        +String email
        +String hashed_password
        +Boolean is_active
        +Boolean is_superuser
        +DateTime last_login
        +DateTime created_at
        +DateTime updated_at
        +roles() List~Role~
        +isSuperAdmin() Boolean
    }

    class Role {
        +BigInt id
        +String code
        +String name
        +String description
        +DateTime created_at
        +DateTime updated_at
        +permissions() List~Permission~
        +isBuiltin() Boolean
    }

    class Permission {
        +BigInt id
        +String code
        +String name
        +String description
        +DateTime created_at
        +DateTime updated_at
        +isBuiltin() Boolean
    }

    class UserRole {
        +BigInt user_id
        +BigInt role_id
    }

    class RolePermission {
        +BigInt role_id
        +BigInt permission_id
    }

    class ModelProvider {
        +BigInt id
        +String name
        +String type
        +String status
        +String endpoint
        +String api_key
        +String description
    }

    class LLMModel {
        +BigInt id
        +String name
        +String model_id
        +BigInt provider_id
        +String capabilities
        +Integer context_length
        +String status
        +Boolean is_default
        +Numeric input_price
        +Numeric output_price
        +String currency
        +String description
    }

    User "1" --> "0..*" UserRole : 拥有
    Role "1" --> "0..*" UserRole : 被分配
    Role "1" --> "0..*" RolePermission : 拥有
    Permission "1" --> "0..*" RolePermission : 被授予
    User ..> Role : 多对多（经 user_roles）
    Role ..> Permission : 多对多（经 role_permissions）
    ModelProvider "1" --> "0..*" LLMModel : 提供
    LLMModel ..> ModelProvider : 智能助手读取默认模型配置
```

### 1.2 概念规则说明

| 概念 | 说明 |
|------|------|
| 用户（User） | 平台登录主体；`is_superuser=true` 为超级管理员；一个用户可拥有 0..N 个角色 |
| 角色（Role） | 权限集合；内置角色编码 `admin`、`operator`、`viewer` 不可删除；`admin` 角色直通全部权限；角色 `code` 创建后不可修改 |
| 权限（Permission） | 最小授权单元，编码 `模块:操作`；内置权限不可删除；支持精确匹配及 `*`、`模块:*` 通配匹配（匹配不落库） |
| 用户-角色（UserRole） | 多对多关联，复合主键防重复；用户权限为其所有角色权限并集 |
| 角色-权限（RolePermission） | 多对多关联，复合主键防重复；角色权限调整后端下一请求立即生效（每次请求查库，不进 JWT） |
| 模型供应商（ModelProvider）与模型（LLMModel） | 智能助手只读依赖：取 `is_default=true` 且 `status='available'` 的模型及其供应商配置；MVP 不新建会话/消息表 |

---

## 二、物理模型（ER 模型）

### 2.1 V2 核心表物理 ER 图

```mermaid
erDiagram
    users {
        BIGINT id PK
        VARCHAR_50 username UK "用户名，唯一索引 ix_users_username"
        VARCHAR_100 email UK "邮箱，唯一索引 ix_users_email"
        VARCHAR_255 hashed_password "bcrypt 哈希"
        BOOLEAN is_active "是否启用，默认 true"
        BOOLEAN is_superuser "是否超级管理员，默认 false"
        DATETIME last_login "最后登录时间，可空"
        DATETIME created_at "创建时间，默认 CURRENT_TIMESTAMP"
        DATETIME updated_at "更新时间，默认 CURRENT_TIMESTAMP"
    }

    roles {
        BIGINT id PK
        VARCHAR_100 code UK "角色编码，唯一"
        VARCHAR_100 name "角色名称"
        VARCHAR_200 description "角色描述，可空"
        DATETIME created_at
        DATETIME updated_at
    }

    permissions {
        BIGINT id PK
        VARCHAR_100 code UK "权限编码（模块:操作），唯一"
        VARCHAR_100 name "权限名称"
        VARCHAR_200 description "权限描述，可空"
        DATETIME created_at
        DATETIME updated_at
    }

    user_roles {
        BIGINT user_id PK, FK "→ users.id ON DELETE CASCADE"
        BIGINT role_id PK, FK "→ roles.id ON DELETE CASCADE"
    }

    role_permissions {
        BIGINT role_id PK, FK "→ roles.id ON DELETE CASCADE"
        BIGINT permission_id PK, FK "→ permissions.id ON DELETE CASCADE"
    }

    model_providers {
        BIGINT id PK
        VARCHAR_100 name "供应商名称"
        VARCHAR_50 type "openai/anthropic/aliyun/azure/local/custom"
        VARCHAR_50 status "connected/disconnected/error"
        VARCHAR_500 endpoint "API 端点地址"
        TEXT api_key "API 密钥（不得下发浏览器）"
        VARCHAR_500 description "描述，可空"
        DATETIME created_at
        DATETIME updated_at
    }

    models {
        BIGINT id PK
        VARCHAR_100 name "模型显示名称"
        VARCHAR_100 model_id UK "模型标识符，唯一"
        BIGINT provider_id FK "→ model_providers.id ON DELETE CASCADE"
        VARCHAR_500 capabilities "逗号分隔能力标签，可空"
        INTEGER context_length "上下文窗口大小"
        VARCHAR_50 status "available/unavailable/rate_limited"
        NUMERIC_10_6 input_price "输入价格/1K tokens"
        NUMERIC_10_6 output_price "输出价格/1K tokens"
        VARCHAR_10 currency "货币单位"
        BOOLEAN is_default "是否默认模型"
        TEXT description "描述，可空"
        DATETIME created_at
        DATETIME updated_at
    }

    users ||--o{ user_roles : "分配"
    roles ||--o{ user_roles : "属于"
    roles ||--o{ role_permissions : "拥有"
    permissions ||--o{ role_permissions : "授予"
    model_providers ||--o{ models : "提供"
```

> 类型说明：只有 `BaseModel.id` 主键使用 `BigInteger().with_variant(Integer, "sqlite")`，在 SQLite 中为 `INTEGER`（自增需求）；所有外键列（`user_roles.*`、`role_permissions.*`、`models.provider_id`）保持 `BigInteger`，在 SQLite 中实际类型为 `BIGINT`（SQLite 类型亲和性可兼容外键引用）。MySQL 下主键/外键均为 `BIGINT`。时间字段由 `BaseModel`/`TimestampMixin` 统一提供 `CURRENT_TIMESTAMP` 默认值（`updated_at` 带 `onupdate=now()`）。

### 2.2 物理索引与约束清单

| 表 | 主键 | 唯一约束/唯一索引 | 普通索引 | 外键（ON DELETE） |
|----|------|------------------|----------|-------------------|
| `users` | `id` | `username`（`ix_users_username`，由 `unique=True,index=True` 生成唯一索引）；`email`（`ix_users_email`，唯一索引） | — | — |
| `roles` | `id` | `code`（`UNIQUE(code)`） | — | — |
| `permissions` | `id` | `code`（`UNIQUE(code)`） | — | — |
| `user_roles` | `(user_id, role_id)` 复合主键 | 复合主键天然防重复 | — | `user_id → users.id CASCADE`；`role_id → roles.id CASCADE` |
| `role_permissions` | `(role_id, permission_id)` 复合主键 | 复合主键天然防重复 | — | `role_id → roles.id CASCADE`；`permission_id → permissions.id CASCADE` |
| `model_providers` | `id` | — | — | — |
| `models` | `id` | `model_id`（`UNIQUE(model_id)`） | — | `provider_id → model_providers.id CASCADE` |

**索引说明：** 现有索引已满足按 `username`/`email` 登录查询、按 `role.code`/`permission.code` 唯一约束查找及关联表主键查询的需要；V2 不新增索引。若后续存在按 `provider_id` 过滤模型的性能诉求，可在数据库设计评审后单独提出（不在本期范围）。

### 2.3 既有业务表关系概览（本期结构不变）

```mermaid
erDiagram
    model_providers ||--o{ models : "provider_id"
    models ||--o{ agents : "model_id (SET NULL)"
    agents ||--o{ agent_versions : "agent_id (CASCADE)"
    prompts ||--o{ prompt_versions : "prompt_id (CASCADE)"
    knowledge_bases ||--o{ documents : "knowledge_base_id (CASCADE)"
    documents ||--o{ segments : "document_id (CASCADE)"
    knowledge_bases ||--o{ segments : "knowledge_base_id (CASCADE)"

    model_providers {
        BIGINT id PK
    }
    models {
        BIGINT id PK
    }
    agents {
        BIGINT id PK
    }
    agent_versions {
        BIGINT id PK
    }
    prompts {
        BIGINT id PK
    }
    prompt_versions {
        BIGINT id PK
    }
    knowledge_bases {
        BIGINT id PK
    }
    documents {
        BIGINT id PK
    }
    segments {
        BIGINT id PK
    }
    tools {
        BIGINT id PK
    }
```

`tools` 为独立表，无外键关联；`agents`、`prompts`、`knowledge_bases`、`documents`、`segments`、`tools` 等既有表在 V2 中仅通过接口权限校验受保护，表结构/数据不变（详见 PRD 第 3.2.4 节接口权限映射）。

---

## 三、物理表数据字典（V2 核心表）

### 3.1 `users`（用户表）

| 字段 | 类型（SQLAlchemy / SQLite） | 可空 | 默认值 | 约束/索引 | 说明 |
|------|-----------------------------|------|--------|-----------|------|
| `id` | BigInteger → Integer（SQLite） | 否 | 自增 | PK | 用户 ID |
| `username` | String(50) / VARCHAR(50) | 否 | — | UNIQUE + INDEX `ix_users_username` | 用户名 |
| `email` | String(100) / VARCHAR(100) | 否 | — | UNIQUE + INDEX `ix_users_email` | 邮箱 |
| `hashed_password` | String(255) | 否 | — | — | bcrypt 密码哈希，禁止明文/日志输出 |
| `is_active` | Boolean | 否 | `true`（应用默认） | — | 是否启用；禁用用户 token 校验返回 401 |
| `is_superuser` | Boolean | 否 | `false`（应用默认） | — | 超级管理员标志；直通全部权限 |
| `last_login` | DateTime | 是 | NULL | — | 最后登录时间 |
| `created_at` | DateTime | 否 | `CURRENT_TIMESTAMP` | — | 创建时间（`TimestampMixin`） |
| `updated_at` | DateTime | 否 | `CURRENT_TIMESTAMP`（`onupdate=now()`） | — | 更新时间（`TimestampMixin`） |

### 3.2 `roles`（角色表）

| 字段 | 类型 | 可空 | 默认值 | 约束/索引 | 说明 |
|------|------|------|--------|-----------|------|
| `id` | BigInteger（SQLite Integer） | 否 | 自增 | PK | 角色 ID |
| `code` | String(100) | 否 | — | UNIQUE | 角色编码（内置：`admin`/`operator`/`viewer`）；不可修改 |
| `name` | String(100) | 否 | — | — | 角色名称 |
| `description` | String(200) | 是 | NULL | — | 角色描述 |
| `created_at`/`updated_at` | DateTime | 否 | `CURRENT_TIMESTAMP` | — | 时间戳 |

### 3.3 `permissions`（权限表）

| 字段 | 类型 | 可空 | 默认值 | 约束/索引 | 说明 |
|------|------|------|--------|-----------|------|
| `id` | BigInteger（SQLite Integer） | 否 | 自增 | PK | 权限 ID |
| `code` | String(100) | 否 | — | UNIQUE | 权限编码 `模块:操作`（如 `agent:read`）；不可修改 |
| `name` | String(100) | 否 | — | — | 权限中文名称 |
| `description` | String(200) | 是 | NULL | — | 权限描述 |
| `created_at`/`updated_at` | DateTime | 否 | `CURRENT_TIMESTAMP` | — | 时间戳 |

### 3.4 `user_roles`（用户-角色关联表）

| 字段 | 类型 | 可空 | 约束 | 说明 |
|------|------|------|------|------|
| `user_id` | BigInteger（SQLite 实际类型 BIGINT） | 否 | PK 之一；FK → `users.id` ON DELETE CASCADE | 用户 ID |
| `role_id` | BigInteger（SQLite 实际类型 BIGINT） | 否 | PK 之一；FK → `roles.id` ON DELETE CASCADE | 角色 ID |

### 3.5 `role_permissions`（角色-权限关联表）

| 字段 | 类型 | 可空 | 约束 | 说明 |
|------|------|------|------|------|
| `role_id` | BigInteger（SQLite 实际类型 BIGINT） | 否 | PK 之一；FK → `roles.id` ON DELETE CASCADE | 角色 ID |
| `permission_id` | BigInteger（SQLite 实际类型 BIGINT） | 否 | PK 之一；FK → `permissions.id` ON DELETE CASCADE | 权限 ID |

### 3.6 `model_providers`（模型供应商表，助手依赖）

| 字段 | 类型 | 可空 | 默认值 | 约束/索引 | 说明 |
|------|------|------|--------|-----------|------|
| `id` | BigInteger（SQLite Integer） | 否 | 自增 | PK | 供应商 ID |
| `name` | String(100) | 否 | — | — | 供应商名称 |
| `type` | String(50) | 否 | — | — | `openai/anthropic/aliyun/azure/local/custom` |
| `status` | String(50) | 否 | `"disconnected"` | — | 连接状态 |
| `endpoint` | String(500) | 否 | — | — | API 端点地址 |
| `api_key` | Text | 是 | NULL | — | API 密钥；接口不得返回，仅后端模型调用使用 |
| `description` | String(500) | 是 | NULL | — | 描述 |
| `created_at`/`updated_at` | DateTime | 否 | `CURRENT_TIMESTAMP` | — | 时间戳 |

### 3.7 `models`（大语言模型表，助手依赖）

| 字段 | 类型 | 可空 | 默认值 | 约束/索引 | 说明 |
|------|------|------|--------|-----------|------|
| `id` | BigInteger（SQLite Integer） | 否 | 自增 | PK | 模型 ID |
| `name` | String(100) | 否 | — | — | 模型显示名称 |
| `model_id` | String(100) | 否 | — | UNIQUE | 模型标识符（如 `gpt-4`） |
| `provider_id` | BigInteger（SQLite 实际类型 BIGINT） | 否 | — | FK → `model_providers.id` ON DELETE CASCADE | 所属供应商 |
| `capabilities` | String(500) | 是 | NULL | — | 能力标签，逗号分隔（`function_call,vision,streaming`） |
| `context_length` | Integer | 否 | `4096` | — | 上下文窗口大小（助手截断策略依据） |
| `status` | String(50) | 否 | `"available"` | — | `available/unavailable/rate_limited` |
| `input_price` | Numeric(10,6) | 否 | `0` | — | 输入价格（每 1K tokens） |
| `output_price` | Numeric(10,6) | 否 | `0` | — | 输出价格（每 1K tokens） |
| `currency` | String(10) | 否 | `"USD"` | — | 货币单位 |
| `is_default` | Boolean | 否 | `false` | — | 是否默认模型（助手读取 `is_default=true` 且 `status=available`） |
| `description` | Text | 是 | NULL | — | 描述 |
| `created_at`/`updated_at` | DateTime | 否 | `CURRENT_TIMESTAMP` | — | 时间戳 |

---

## 四、种子数据设计

### 4.1 内置权限（50 个）

| 模块 | 权限编码 |
|------|----------|
| 智能助手（1） | `assistant:use` |
| Agent管理（5） | `agent:read`、`agent:create`、`agent:update`、`agent:delete`、`agent:publish` |
| 模型管理（4） | `model:read`、`model:create`、`model:update`、`model:delete` |
| Prompt管理（5） | `prompt:read`、`prompt:create`、`prompt:update`、`prompt:delete`、`prompt:publish` |
| 知识库（4） | `knowledge:read`、`knowledge:create`、`knowledge:update`、`knowledge:delete` |
| 工具管理（4） | `tool:read`、`tool:create`、`tool:update`、`tool:delete` |
| 对话日志（1） | `conversation:read` |
| 数据统计（1） | `analytics:read` |
| 用户管理（5） | `user:read`、`user:create`、`user:update`、`user:delete`、`user:assign_role` |
| 角色管理（5） | `role:read`、`role:create`、`role:update`、`role:delete`、`role:assign_permission` |
| 权限管理（4） | `permission:read`、`permission:create`、`permission:update`、`permission:delete` |
| API密钥预留（4） | `api_key:read`、`api_key:create`、`api_key:update`、`api_key:delete` |
| 审计日志预留（1） | `audit:read` |
| 告警规则预留（4） | `alert:read`、`alert:create`、`alert:update`、`alert:delete` |
| 系统配置预留（2） | `setting:read`、`setting:update` |

> 权限中文名称/描述以 PRD 3.2.3 权威清单为准，由 `src/core/permissions.py` 中的内置目录统一维护，`init_data.py` 引用该目录，避免重复定义。

### 4.2 内置角色与权限映射（落库为显式编码）

| 角色 | 名称 | 权限集合 |
|------|------|----------|
| `admin` | 管理员 | 全部 50 个内置权限（且 `is_superuser=true` 或角色 `admin` 直通） |
| `operator` | 运营人员 | `agent` 5 项 + `model` 4 项 + `prompt` 5 项 + `knowledge` 4 项 + `tool` 4 项 + `conversation:read` + `analytics:read` + `assistant:use`（共 25 项）；不含任何系统管理权限 |
| `viewer` | 只读访客 | `agent:read`、`model:read`、`prompt:read`、`knowledge:read`、`tool:read`、`conversation:read`、`analytics:read`、`assistant:use`（共 8 项） |

### 4.3 演示账号

| 用户名 | 密码（明文仅演示） | 邮箱 | `is_superuser` | 角色 |
|--------|-------------------|------|----------------|------|
| `admin` | `123456` | `admin@example.com` | `true` | `admin` |
| `operator` | `123456` | `operator@example.com` | `false` | `operator` |
| `viewer` | `123456` | `viewer@example.com` | `false` | `viewer` |

- 密码使用 `hash_password("123456")` 生成 bcrypt 哈希后落库。
- 已存在的账号（如 `admin`）不重置密码/状态；缺失账号才创建。
- 现有库中的其他用户（如 `zhangsan`，角色 `operator`）完整保留，不修改其角色分配。

---

## 五、旧权限编码迁移设计

### 5.1 当前已有库状态（本地 `chenguang.db` 实测）

| 项目 | 现状 |
|------|------|
| 角色 | `admin`、`operator` |
| 权限（12 条旧编码） | `user:list`、`user:create`、`user:update`、`user:delete`、`role:list`、`role:assign`、`permission:list`、`agent:*`、`model:*`、`prompt:*`、`knowledge:*`、`tool:*` |
| 用户 | `admin`（超级管理员，`admin` 角色）、`zhangsan`（`operator` 角色） |
| 角色权限 | `admin` 拥有全部 12 条旧权限；`operator` 拥有 `user:list`、`role:list`、`permission:list` |

### 5.2 旧编码映射表（一次性迁移）

| 旧编码 | 迁移授予的新权限 |
|--------|-----------------|
| `user:list` | `user:read` |
| `user:create` / `user:update` / `user:delete` | 编码已在新目录中，保持不变并入内置权限 |
| `role:list` | `role:read` |
| `role:assign` | `role:assign_permission` |
| `permission:list` | `permission:read` |
| `agent:*` | `agent:read`、`agent:create`、`agent:update`、`agent:delete`、`agent:publish` |
| `model:*` | `model:read`、`model:create`、`model:update`、`model:delete` |
| `prompt:*` | `prompt:read`、`prompt:create`、`prompt:update`、`prompt:delete`、`prompt:publish` |
| `knowledge:*` | `knowledge:read`、`knowledge:create`、`knowledge:update`、`knowledge:delete` |
| `tool:*` | `tool:read`、`tool:create`、`tool:update`、`tool:delete` |

### 5.3 迁移算法（`sync_builtin_rbac`，幂等）

> 目标实现位置：`init_data.py`；由 `bootstrap_db.py` 在已有数据库升级/启动路径调用（CLI 约定见授权模块计划）。

1. **补齐内置权限**：按 `src/core/permissions.py` 的 `BUILTIN_PERMISSIONS` 按 `code` 查询；缺失则插入；已存在时**不覆盖**管理员已修改的 `name`/`description`，仅在字段为空（NULL/空字符串）时补齐为目录默认值（不修改 `id`、不删除自定义权限；与 PRD 3.3.4“内置权限 name/description 允许修改”一致）。
2. **补齐内置角色**：确保 `admin`、`operator`、`viewer` 三个角色存在（按 `code` 查询，缺失插入；已存在不覆盖名称/描述）。
3. **检测旧编码**：仅当存在“旧编码记录（`code` 属于 `LEGACY_PERMISSION_MAP` 键集合且不在 `BUILTIN_PERMISSION_CODES` 中）**且该旧权限记录仍被内置 `admin` 角色持有**”时，才判定为旧版本升级场景。由于 `admin` 角色权限不可通过接口修改（30011），且迁移完成后其旧权限与旧权限记录会被清理，该条件只会在首次升级时命中；之后管理员即便创建名为 `agent:*` 的自定义权限、或把它授予 `operator`/`viewer`，也不会误触发内置角色重置：
   - **若检测到旧编码（升级场景）**：
     a. 对每个引用旧权限的角色（包括内置角色与自定义角色）：将对应映射后的新权限 ID 追加到 `role_permissions`（`ON CONFLICT/存在则跳过`），保留原有其它权限；
     b. 将内置角色（`admin`、`operator`、`viewer`）的权限集合重置为 4.2 定义的权威映射（`admin` 全部内置权限；`operator` 业务模块权限；`viewer` 只读权限）；
     c. 删除所有旧编码权限记录（`role_permissions` 中引用它们的行先删除，再删除 `permissions` 行），旧编码不再出现在权限页；
     d. 对 `user:create`/`user:update`/`user:delete` 等新目录已包含的同名编码，不删除，仅纳入内置权限。
   - **若未检测到旧编码（已是新版本/全新初始化）**：跳过旧编码迁移与内置角色重置，只做步骤 1、2、4 的“补齐缺失”。
4. **补齐演示账号**：按 `username` 查询 `operator`、`viewer`；缺失则用 bcrypt 哈希 `123456` 创建并绑定对应内置角色；已存在不改密码、不覆盖角色。`admin` 若缺失则按 4.3 创建并置 `is_superuser=true`（已有则不动）。
5. **提交事务**：所有步骤在同一数据库事务内执行；出现异常整体回滚，不留下半迁移状态。

**幂等性要求：** 重复执行后，权限总数为内置 50 个 + 原有自定义权限（若有），内置角色权限集合等于权威映射（若管理员后续调整过，则再次执行时因已无旧编码不会覆盖），`user_roles`/`role_permissions` 无重复行，用户数据无变化（除缺失的演示账号）。

### 5.4 调用位置与执行路径

| 场景 | 执行路径 |
|------|----------|
| 全新数据库 | `bootstrap_db.build_fresh()` → `python init_data.py` → `seed_all`（`seed_auth` 使用新目录写入内置角色/权限/演示账号）→ `stamp head` |
| 已有数据库（正常升级） | `bootstrap_db.main()` 执行 `alembic upgrade head` 成功后，调用 `init_data.py --sync-rbac` → 执行 `sync_builtin_rbac(db)` |
| 已有库缺 `alembic_version` 但有数据 | `bootstrap_db` 执行 `alembic stamp head` 后调用 `init_data.py --sync-rbac` |
| 本地手工初始化/测试 | 直接执行 `python init_data.py --sync-rbac`（仅同步 RBAC 数据，不重复灌业务演示数据） |

> 说明：V2 无 schema DDL 变更，因此不需要新建 Alembic migration；数据同步通过 `init_data.py` 的幂等函数完成。`bootstrap_db.py` 通过子进程调用（沿用现有 `run()` 风格），失败时 `bootstrap_db` 返回非零退出码并输出错误日志。
>
> **验证方式说明**：`src/core/config.py` 的 `DATABASE_URL` 是硬编码相对路径属性，不支持环境变量覆盖。因此对旧库迁移的自动化验证统一在 `pytest` 中使用**临时 SQLite 文件 + 独立的 async engine/session** 直接调用 `sync_builtin_rbac(db)`，不得改动真实 `chenguang.db`；如需命令行人工验证，先备份真实 `chenguang.db`，在临时目录创建副本并显式使用指向副本的临时 engine/session 执行，验证后恢复。

---

## 六、数据一致性与安全设计

### 6.1 事务与并发

- `sync_builtin_rbac` 使用单个 `AsyncSession` 与单次提交；异常自动回滚。
- 唯一约束（`users.username`、`users.email`、`roles.code`、`permissions.code`、`models.model_id`）与复合主键防止并发重复插入；同步按 `code`/`username` 查询后再插入（现有 SQLite 单进程启动场景无高并发写入）。
- 应用启动不重复执行破坏性操作；同步函数幂等。

### 6.2 外键与删除保护

- SQLAlchemy 模型已声明关联表 `ON DELETE CASCADE`；服务层保护：
  - 删除内置角色 → `BizException(code=30010, message="内置角色不可删除")`；
  - 修改 `admin` 角色权限 → `BizException(code=30011, message="管理员角色权限不可修改")`；
  - 删除内置权限 → `BizException(code=30012, message="内置权限不可删除")`。
- SQLite 默认不强制外键约束；**实施要求（归属授权模块 Task 4）**：在 `src/infra/database.py` 的 SQLAlchemy 引擎上注册 `connect` 事件，对 SQLite 连接执行 `PRAGMA foreign_keys=ON`（不改变表结构），确保自定义角色/权限/用户被删除时 `role_permissions`/`user_roles` 级联清理，避免孤儿关联与 SQLite 主键复用导致的越权风险；授权模块保护测试需断言删除后关联表无残留行。
- 删除用户时 `user_roles` 级联清理（现有模型已声明）。

### 6.3 安全与脱敏

- `users.hashed_password` 使用 bcrypt；接口 `UserMeRead` 仅返回 `id/username/email/is_active/is_superuser/roles/permissions`，不返回密码哈希。
- `model_providers.api_key` 不进入任何返回给前端的 Pydantic Schema（已核实 `src/modules/provider/schema.py:ProviderRead` 不包含 `api_key` 字段；智能助手服务端读取 `api_key` 调用模型，不在响应/日志中输出）。
- 数据库文件 `chenguang.db` 为本地开发库；提交时需保持 `.gitignore` 排除，不提交到版本库。
- 迁移失败时保留现有 `bootstrap_db.rebuild_from_backup()` 行为（仅在 Alembic 迁移失败时备份重建），RBAC 同步失败不应触发重建，应回滚事务并报错退出。

### 6.4 备份与回滚

- 结构无变更，回滚数据库层面仅需回退本次同步产生的数据（权限/角色/用户新增）。建议升级前由运维/开发者手工备份 `chenguang.db`（本地已由 bootstrap 在结构损坏场景自动备份）。
- 若同步逻辑有缺陷需回退：使用同步前备份文件恢复；由于未执行 DDL 变更，无需执行 Alembic `downgrade`。

---

## 七、任务分解（数据库相关工作）

> 本计划阶段只定义设计，不编写代码；以下任务供后续实施阶段按顺序执行。

### Task 1: 核对现有数据库结构与设计一致性

**Files:**
- Read: `src/core/base_model.py`、`src/modules/user/model.py`、`src/modules/role/model.py`、`src/modules/permission/model.py`、`src/modules/model/model.py`、`src/modules/provider/model.py`、`alembic/versions/4b88a7dc3af1_rbac完整模型.py`、`alembic/versions/dba27c2c010c_创建model_providers表.py`、`alembic/versions/970adb756ea9_创建models表.py`
- Modify: 无（文档核对）

**Interfaces:**
- Consumes: 本文件第二、三章数据字典
- Produces: 现有 schema 与设计一致性的核对结论（无 DDL 变更）

- [ ] **Step 1: 对照 ORM 模型与数据字典逐表核对**

确认 `users/roles/permissions/user_roles/role_permissions/models/model_providers` 字段、类型、唯一约束、外键与本文档一致；确认 `alembic_version` 当前为 `d858feccac09`，V2 无需新增 migration。

- [ ] **Step 2: 确认 SQLite 外键行为并落实实施归属**

检查 `src/infra/database.py` 连接配置，确认当前未启用 SQLite 外键；该项实施动作（连接事件执行 `PRAGMA foreign_keys=ON` + 测试）明确归属 **授权模块计划 Task 4**，本任务只记录设计要求与验证点（不修改 Schema）。

### Task 2: 核对权限目录/迁移约定与代码实现归属（文档核对任务）

**Files:**
- Read: `docs/prd/PROJECT_SPEC_V2.md`、`src/modules/user/model.py`、`src/modules/role/model.py`、`src/modules/permission/model.py`、`init_data.py`、`bootstrap_db.py`
- Modify: 无代码改动（实现任务由认证模块 Task 1 与授权模块 Task 5 承担，避免同一文件重复归属）

**Interfaces:**
- Consumes: 数据库设计计划第 4、5 章常量与迁移约定；认证模块计划 `src/core/permissions.py` 常量接口；授权模块计划 `sync_builtin_rbac`/CLI 接口
- Produces: 权限目录/迁移约定与实施任务的一致性核对结论（无重复实施项）

- [ ] **Step 1: 核对数据库设计约定与实现任务一致**

逐项比对本文件第 4~6 章与 [认证模块-plan.md](./认证模块-plan.md) Task 1（`src/core/permissions.py`）、[授权模块-plan.md](./授权模块-plan.md) Task 4/5（内置保护、`sync_builtin_rbac`、`--sync-rbac`、`bootstrap_db.py` 集成）的常量名、映射内容、错误码、演示账号与测试断言是否一致；发现不一致时更新本文档或对应模块计划（以 PRD 为准）。

- [ ] **Step 2: 核对测试验证方式**

确认 `test/test_seed_sync.py` 的验证方式符合 5.4 节“临时 SQLite 引擎/会话直接调用 `sync_builtin_rbac`，不修改真实 `chenguang.db`”；确认外键级联实施与测试归属授权模块 Task 4。

### Task 3: 数据字典与 ER 文档同步维护

**Files:**
- Modify: `docs/design/plans/数据库设计-plan.md`（本文件，评审后如有调整）
- Read: `docs/prd/PROJECT_SPEC_V2.md`

**Interfaces:**
- Consumes: 实施阶段的最终 schema/数据变更
- Produces: 与实现一致的数据库设计文档

- [ ] **Step 1: 评审后核对文档与代码最终一致**

若实施阶段仅按设计完成（无 schema 变更、权限常量与同步逻辑一致），保持本文件为准；如有调整，更新对应字段/映射表与变更记录。

---

## 八、计划自检清单

- [ ] 概念模型（类图）已覆盖 `User / Role / Permission / UserRole / RolePermission / ModelProvider / LLMModel` 及关系说明。
- [ ] 物理模型（ER 模型）已包含 5 张 RBAC 表 + `model_providers/models`，并附既有业务表关系概览。
- [ ] 所有 V2 核心表字段、类型、可空、默认值、唯一约束、索引、外键级联均已列出。
- [ ] 明确 V2 不新增表/不新增 Alembic revision；数据迁移仅涉及种子数据与旧编码同步。
- [ ] 内置 50 个权限、3 个角色映射、3 个演示账号数量核对无误。
- [ ] 旧编码迁移映射、内置角色重置、清理顺序、幂等性、事务回滚已定义。
- [ ] 本阶段未修改任何 ORM 模型、迁移文件或数据库文件。
