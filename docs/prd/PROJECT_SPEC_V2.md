# 辰光Agent平台 — 需求文档 V2（RBAC + 智能助手）

> 文档版本：V2.0（草案，待评审）
> 编写日期：2026-12-17
> 基线文档：[docs/PROJECT_SPEC.md](../PROJECT_SPEC.md)
> 变更主题：实现完整 RBAC（认证 + 授权），规划智能助手（通用 AI 对话助手）

---

## 一、背景与目标

### 1.1 背景

辰光Agent平台已成功启动，现有需求（用户/角色/权限管理、登录认证、Agent/模型/Prompt/知识库/工具等模块）均已测试通过。当前系统已经具备：

- **认证**：`POST /api/v1/auth/login`、图形验证码、JWT（30 分钟有效，Bearer token）以及前端登录页与 `AuthGuard`。
- **RBAC 基础数据**：用户、角色、权限三张资源及其 M:N 关系，对应的后端 CRUD 接口、前端管理页面和初始化种子数据。
- **业务模块**：Agent、模型/供应商、Prompt、知识库、工具等前后端模块均已注册并可用。

但现状存在明确缺口：

1. **缺少授权（鉴权）落地**：`src/core/deps.py:get_current_user()` 只解析 JWT 并查出用户，没有校验该用户是否拥有访问某接口/资源的权限；除登录与验证码外，现有接口均未挂权限校验依赖。
2. **前后端权限数据不一致**：`init_data.py` 的种子权限编码为 `user:list`、`agent:*` 等，而前端 mock 权限数据使用 `agent:read`、`agent:create` 等；两套编码未统一，且缺少完整权限目录与角色授权映射。
3. **前端无权限联动**：侧边栏菜单、路由、页面内按钮/操作均未按角色/权限控制，仅做了“是否登录”的守卫。
4. **缺少智能助手**：前后端均无智能助手模块。需要在本版 PRD 中完成需求定义与边界规划，具体开发排期在后续迭代进行。

### 1.2 为什么现在做

平台已经有角色/权限管理员页面和完整的用户体系，但权限只停留在“数据可配置”阶段，**没有真正生效**。现在补齐 RBAC，可以让“谁能看到什么、谁能操作什么”真正落地，形成企业级平台的最小安全闭环；同时为后续智能助手等新模块预留统一的权限接入方式和权限点。

### 1.3 本次目标

- 补齐 **认证** 的配套能力：登录后前端可获取当前用户信息、角色与权限集合；统一未登录（401）与无权限（403）的处理。
- 落地 **授权**：后端所有受保护接口统一做权限校验；前端菜单、路由、按钮/操作按权限联动；超管直通。
- 统一 **权限目录、权限命名规范、内置角色与初始化数据**，保证可配置、可演示、可演进。
- 完成 **智能助手** 的需求规划（定位为通用 AI 对话助手，后续迭代实现），明确目标、范围、边界与验收标准。

### 1.4 非目标（本期不做）

- 数据级/行级权限（如“只能查看自己创建的 Agent”）、多租户隔离、组织/部门维度权限。
- 字段级权限控制。
- SSO / OAuth2 / 第三方登录、刷新 token（refresh token）机制、服务端登出/黑名单。
- 智能助手的 Agent 编排、工具调用、知识库检索、会话历史持久化、文件/图片上传（作为后续演进）。
- 审计日志后端落库（前端已有 mock 页面，本期只保留权限点预留）。
- API Key 管理、告警规则、系统配置的后端实现（前端已有 mock 页面，本期只预留权限点）。

---

## 二、总体方案与关键决策

### 2.1 授权范围方案（已确认）

| 方案 | 内容 | 结论 |
|------|------|------|
| A. 仅后端接口级授权 | 后端接口拦截权限，前端不感知 | 不采用 |
| **B. 后端接口授权 + 前端菜单/按钮/路由联动** | 后端兜底校验 + 前端按权限显隐菜单/按钮 + 路由拦截 | **采用** |
| C. 在 B 上增加数据级权限 | 需要资源归属字段、查询过滤改造 | 不采用（列入后续演进） |

**选择理由**：角色、权限、用户管理页面与接口已经存在，缺少的正是“后端拦截 + 前端按权限展示”。B 方案体验完整、改造成本可控；C 方案需要给各业务表增加归属字段并改造所有查询，暂无明显业务诉求，不纳入本期。

### 2.2 智能助手形态方案（已确认）

| 方案 | 内容 | 结论 |
|------|------|------|
| A. 平台使用答疑 | 悬浮按钮，按平台说明文档回答功能怎么用 | 不采用 |
| **B. 通用 AI 对话助手** | 侧边栏独立“智能助手”页面，聊天窗口，调用平台已配置的大模型，支持多轮对话 | **采用（后续实现）** |
| C. 绑定已有 Agent 的对话助手 | 选定一个对话型 Agent 来问答，复用 Agent 配置 | 不采用 |

**选择理由**：B 最符合“智能助手”的产品预期，可直接复用平台已有的模型与供应商配置；依赖模型配置与大模型调用能力，开发量最大，因此明确为后续迭代实现。

### 2.3 统一约定

- 响应包装沿用 `ResponseSchema`：`{"code": 200, "message": "success", "data": ...}`。
- 业务异常沿用 `BizException`：**HTTP 状态码统一 200，业务状态放在 `code` 字段**（现有 `register_exception_handlers` 约定，不破坏已有测试与前端处理习惯）。
  - 未登录/token 失效/账号禁用：`code = 401`。
  - 已登录但无权限：`code = 403`，`message = "无权限执行此操作"`（或更具体说明）。
- 权限编码统一为 `模块:操作`（小写英文，冒号分隔）：如 `agent:read`、`user:assign_role`。
- 权限校验**不在 JWT 中缓存权限列表**：每次请求从数据库读取用户、角色、权限（现有 `lazy="selectin"` 关系可复用），角色/权限调整后下一次请求立即生效。

---

## 三、RBAC 模块需求

### 3.1 认证（Authentication）

认证即登录，沿用现有实现并进行必要补齐。

#### 3.1.1 登录流程（沿用）

`POST /api/v1/auth/login`

- 请求体：`{username, password, captcha_key, captcha_code}`
- 校验顺序：验证码（Redis，5 分钟有效）→ 用户存在性 → 用户启用状态 → 密码校验（bcrypt）→ 更新 `last_login` → 签发 JWT（HS256，30 分钟有效，`sub` 为 `str(user.id)`）。
- 登录失败沿用现有业务错误码（10002 用户不存在 / 10003 密码错误 / 10004 用户禁用 / 验证码相关错误码），不改为 401（401 专用于“未登录或 token 失效”）。
- 验证码接口 `GET /api/v1/captcha`、`POST /api/v1/captcha` 无需登录，保持公开。

#### 3.1.2 当前用户信息接口（扩展）

- 接口：`GET /api/v1/users/me`（已有接口，本期扩展返回内容）。
- 鉴权要求：仅要求登录，不额外要求权限点。
- 响应 `data` 扩展为 `UserMeRead`：

  | 字段 | 类型 | 说明 |
  |------|------|------|
  | id | int | 用户 ID |
  | username | str | 用户名 |
  | email | str | 邮箱 |
  | is_active | bool | 是否启用 |
  | is_superuser | bool | 是否超级管理员 |
  | roles | list[{id, code, name}] | 用户角色列表 |
  | permissions | list[str] | 用户拥有的全部权限编码去重集合；超级管理员返回 `["*"]` |

- 权限计算规则：合并用户所有角色的权限编码并去重；`is_superuser=true` 或拥有 `admin` 角色时返回 `["*"]`（视为拥有全部权限）。
- 登录接口 `POST /auth/login` 响应结构保持不变（仅返回 `access_token`、`token_type`）；前端登录成功后调用 `GET /users/me` 获取用户与权限信息。
- 前端页面刷新后若存在 token，则重新调用 `GET /users/me` 拉取权限；若返回 401 则清除登录态并跳转登录页。

#### 3.1.3 401 / 403 约定

- **401**：未携带 token、token 非法/过期、用户不存在、账号被禁用、用户被删除。
- **403**：用户已登录且账号有效，但缺少当前接口所需的权限点。
- 前端 `ApiClient` 必须解析统一响应体中的 `code`：
  - `code === 401`：清除 token 与本地用户/权限状态，跳转 `/login`。
  - `code === 403`：不清除登录态，抛出可识别的“无权限”错误，由调用页面展示提示（如 toast“无权限执行此操作”）。
- 公开接口清单（无需登录，无需权限）：
  - `GET /health`
  - `/docs`、`/redoc`、`/openapi.json`
  - `GET /api/v1/captcha`、`POST /api/v1/captcha`
  - `POST /api/v1/auth/login`

### 3.2 权限模型与权限目录

#### 3.2.1 模型

- 沿用现有 `users`、`roles`、`permissions`、`user_roles`、`role_permissions` 表结构，不新增表。
- 一个用户可拥有多个角色；一个角色可拥有多个权限；用户的权限为所有角色权限的并集。
- 权限匹配规则（后端与前端一致）：
  - 精确匹配：`permission in user_permissions`。
  - 通配匹配：`*` 匹配全部；`模块:*` 匹配该模块下全部操作（如 `agent:*` 匹配 `agent:read`、`agent:create` 等）。保留通配支持用于兼容与便捷配置，内置权限目录仍推荐使用显式权限编码。
  - 超级管理员（`is_superuser=true` 或角色编码为 `admin`）直接放行。

#### 3.2.2 权限编码规范

- 格式：`模块:操作`，全部小写，操作使用 `snake_case`（如 `assign_role`）。
- 模块名采用单数业务名词：`agent`、`model`、`prompt`、`knowledge`、`tool`、`conversation`、`analytics`、`user`、`role`、`permission`、`api_key`、`audit`、`alert`、`setting`、`assistant`。
- 常用操作：`read`、`create`、`update`、`delete`、`publish` 以及业务动作（如 `assign_role`、`assign_permission`、`use`）。
- 权限名称/描述使用中文，权限页面与角色授权页面展示使用。
- 权限编码创建后不建议修改（与现有 `PermissionUpdate` 不允许修改 `code` 一致）。

#### 3.2.3 内置权限目录（权威清单）

> 说明：标记“预留”的权限点对应前端已有 mock 页面但后端尚未实现的模块；本期只纳入权限目录与角色配置、前端菜单控制，后端接口实现时再挂对应校验。

| 模块 | 权限编码 | 中文名称 | 说明 |
|------|---------|---------|------|
| 智能助手 | `assistant:use` | 使用智能助手 | 访问智能助手页面与对话接口 |
| Agent管理 | `agent:read` | 查看 Agent | 列表、详情、版本列表 |
| | `agent:create` | 创建 Agent | |
| | `agent:update` | 编辑 Agent | 修改、启动、停止 |
| | `agent:delete` | 删除 Agent | |
| | `agent:publish` | 发布 Agent | 发布、回滚版本 |
| 模型管理 | `model:read` | 查看模型 | 模型与供应商列表/详情 |
| | `model:create` | 创建模型 | 模型与供应商创建 |
| | `model:update` | 编辑模型 | 模型/供应商修改、供应商连接测试 |
| | `model:delete` | 删除模型 | 模型与供应商删除 |
| Prompt管理 | `prompt:read` | 查看 Prompt | 列表、详情、版本列表 |
| | `prompt:create` | 创建 Prompt | |
| | `prompt:update` | 编辑 Prompt | |
| | `prompt:delete` | 删除 Prompt | |
| | `prompt:publish` | 发布 Prompt | 发布、回滚版本 |
| 知识库 | `knowledge:read` | 查看知识库 | 知识库/文档/分段查询、检索测试 |
| | `knowledge:create` | 创建知识库 | |
| | `knowledge:update` | 编辑知识库 | 知识库信息与配置修改、文档上传/删除/重试、分段编辑/删除 |
| | `knowledge:delete` | 删除知识库 | |
| 工具管理 | `tool:read` | 查看工具 | 列表、详情 |
| | `tool:create` | 创建工具 | 注册工具 |
| | `tool:update` | 编辑工具 | 修改、启用、禁用、测试 |
| | `tool:delete` | 删除工具 | |
| 对话日志 | `conversation:read` | 查看对话日志 | 列表、详情（预留，后端待实现） |
| 数据统计 | `analytics:read` | 查看数据统计 | 用量/费用/效果评估（预留，后端待实现） |
| 用户管理 | `user:read` | 查看用户 | 列表、详情、用户角色查询 |
| | `user:create` | 创建用户 | |
| | `user:update` | 修改用户 | 预留（当前无修改用户接口） |
| | `user:delete` | 删除用户 | |
| | `user:assign_role` | 分配用户角色 | |
| 角色管理 | `role:read` | 查看角色 | 列表、详情 |
| | `role:create` | 创建角色 | |
| | `role:update` | 编辑角色 | |
| | `role:delete` | 删除角色 | |
| | `role:assign_permission` | 分配角色权限 | |
| 权限管理 | `permission:read` | 查看权限 | 列表、详情 |
| | `permission:create` | 创建权限 | |
| | `permission:update` | 编辑权限 | |
| | `permission:delete` | 删除权限 | |
| API密钥（预留） | `api_key:read` | 查看API密钥 | 菜单与列表 |
| | `api_key:create` | 创建API密钥 | 预留 |
| | `api_key:update` | 编辑API密钥 | 预留 |
| | `api_key:delete` | 删除API密钥 | 预留 |
| 审计日志（预留） | `audit:read` | 查看审计日志 | 菜单与列表 |
| 告警规则（预留） | `alert:read` | 查看告警规则 | 菜单与列表 |
| | `alert:create` | 创建告警规则 | 预留 |
| | `alert:update` | 编辑告警规则 | 预留 |
| | `alert:delete` | 删除告警规则 | 预留 |
| 系统配置（预留） | `setting:read` | 查看系统配置 | 菜单与配置查看 |
| | `setting:update` | 修改系统配置 | 保存配置 |

> 说明：工作台 `/`、个人中心 `/profile`、个人设置 `/settings` 不设置权限点，任意已登录用户可访问。

#### 3.2.4 接口 → 权限映射

| 后端接口（前缀 `/api/v1`） | 所需权限 |
|------|---------|
| `GET /captcha`、`POST /captcha`、`POST /auth/login` | 公开 |
| `GET /users/me` | 仅登录 |
| 用户管理 | |
| `GET /users/search`、`GET /users`、`GET /users/{id}`、`GET /users/{id}/roles` | `user:read` |
| `POST /users` | `user:create` |
| `PUT /users/{id}/roles` | `user:assign_role` |
| `DELETE /users/{id}` | `user:delete` |
| 角色管理 | |
| `GET /roles/search`、`GET /roles/`、`GET /roles/{id}` | `role:read` |
| `POST /roles` | `role:create` |
| `PUT /roles/{id}` | `role:update` |
| `DELETE /roles/{id}` | `role:delete` |
| `PUT /roles/{id}/permissions` | `role:assign_permission` |
| 权限管理 | |
| `GET /permissions/search`、`GET /permissions/`、`GET /permissions/{id}` | `permission:read` |
| `POST /permissions` | `permission:create` |
| `PUT /permissions/{id}` | `permission:update` |
| `DELETE /permissions/{id}` | `permission:delete` |
| 供应商（归属模型管理模块） | |
| `GET /providers`、`GET /providers/{id}` | `model:read` |
| `POST /providers` | `model:create` |
| `PUT /providers/{id}`、`POST /providers/{id}/test` | `model:update` |
| `DELETE /providers/{id}` | `model:delete` |
| 模型管理 | |
| `GET /models`、`GET /models/{id}` | `model:read` |
| `POST /models` | `model:create` |
| `PUT /models/{id}` | `model:update` |
| `DELETE /models/{id}` | `model:delete` |
| Prompt管理 | |
| `GET /prompts`、`GET /prompts/{id}`、`GET /prompts/{id}/versions` | `prompt:read` |
| `POST /prompts` | `prompt:create` |
| `PUT /prompts/{id}` | `prompt:update` |
| `DELETE /prompts/{id}` | `prompt:delete` |
| `POST /prompts/{id}/publish`、`POST /prompts/{id}/rollback` | `prompt:publish` |
| 知识库管理 | |
| `GET /knowledge-bases`、`GET /knowledge-bases/{kb_id}`、`GET /knowledge-bases/{kb_id}/documents`、`GET /knowledge-bases/{kb_id}/documents/{doc_id}/segments`、`GET /knowledge-bases/{kb_id}/segments`、`POST /knowledge-bases/{kb_id}/retrieval-test` | `knowledge:read` |
| `POST /knowledge-bases` | `knowledge:create` |
| `PUT /knowledge-bases/{kb_id}`、`PUT /knowledge-bases/{kb_id}/config`、`POST /knowledge-bases/{kb_id}/documents`、`DELETE /knowledge-bases/{kb_id}/documents/{doc_id}`、`POST /knowledge-bases/{kb_id}/documents/{doc_id}/retry`、`PUT /knowledge-bases/{kb_id}/segments/{seg_id}`、`DELETE /knowledge-bases/{kb_id}/segments/{seg_id}` | `knowledge:update` |
| `DELETE /knowledge-bases/{kb_id}` | `knowledge:delete` |
| 工具管理 | |
| `GET /tools`、`GET /tools/{id}` | `tool:read` |
| `POST /tools` | `tool:create` |
| `PUT /tools/{id}`、`POST /tools/{id}/enable`、`POST /tools/{id}/disable`、`POST /tools/{id}/test` | `tool:update` |
| `DELETE /tools/{id}` | `tool:delete` |
| Agent管理 | |
| `GET /agents`、`GET /agents/{id}`、`GET /agents/{id}/versions` | `agent:read` |
| `POST /agents` | `agent:create` |
| `PUT /agents/{id}`、`POST /agents/{id}/start`、`POST /agents/{id}/stop` | `agent:update` |
| `DELETE /agents/{id}` | `agent:delete` |
| `POST /agents/{id}/publish`、`POST /agents/{id}/rollback` | `agent:publish` |
| 智能助手（后续实现） | |
| `POST /assistant/chat`（拟）等全部智能助手接口 | `assistant:use` |
| 预留模块 | |
| 对话日志、数据统计、API密钥、审计日志、告警规则、系统配置等接口（实现时） | 对应模块权限（`conversation:read`、`analytics:read`、`api_key:*`、`audit:read`、`alert:*`、`setting:*`） |

**关联读取依赖**：权限校验按接口严格匹配，不因“写权限”自动授予读权限。部分操作对话框需要额外调用读取接口，自定义角色若需要这些操作，必须同时授予对应读取权限（内置角色已包含所需的读取权限）：

| 操作 | 需要同时具备的读取权限 |
|------|----------------------|
| 给用户分配角色（打开选择角色对话框） | `user:assign_role` + `user:read` + `role:read` |
| 给角色分配权限（打开权限选择列表） | `role:assign_permission` + `role:read` + `permission:read` |
| 创建/编辑 Agent（加载可选模型列表） | `agent:create`/`agent:update` + `model:read` |
| 知识库检索测试/查看分段（进入知识库页面） | `knowledge:read` |

#### 3.2.5 后端授权执行机制

- 在 `src/core/deps.py` 中新增：
  - 权限计算：根据当前用户加载角色与权限编码集合；判断是否超级管理员。
  - `has_permission(user, code)`：支持精确匹配、`*`、`模块:*`。
  - 依赖工厂：`require_permission(code: str)`（单个权限）；如有需要提供 `require_any_permission(*codes)`（满足任一即可）。
- 校验顺序：先认证（无效 token → 401）→ 再检查用户启用状态（→ 401）→ 再校验权限（不足 → 403）。
- 所有业务路由按 3.2.4 映射挂载权限依赖；可通过路由级 `dependencies=[Depends(require_permission("xxx"))]` 或接口参数依赖实现，同一路由组权限一致时优先路由级，混合权限时逐接口挂载。
- 不得出现遗漏：除 3.1.3 公开接口清单和 `GET /users/me` 外，`/api/v1` 下所有接口必须挂权限校验。
- 权限相关的核心逻辑集中管理（例如 `src/core/permissions.py` 中的权限常量/目录与匹配函数），避免在接口层硬编码字符串散落。

### 3.3 角色与初始化数据

#### 3.3.1 内置角色

| 角色编码 | 角色名称 | 权限范围 |
|---------|---------|---------|
| `admin` | 管理员 | 拥有全部权限（系统初始化时授予全部内置权限；且 `is_superuser` 或 `admin` 角色直接放行） |
| `operator` | 运营人员 | 业务模块完整操作权限：`agent:*`（read/create/update/delete/publish）、`model:*`（read/create/update/delete）、`prompt:*`（read/create/update/delete/publish）、`knowledge:read/create/update/delete`、`tool:read/create/update/delete`、`conversation:read`、`analytics:read`、`assistant:use`；**不含**任何系统管理类权限 |
| `viewer` | 只读访客 | 业务模块只读权限：`agent:read`、`model:read`、`prompt:read`、`knowledge:read`、`tool:read`、`conversation:read`、`analytics:read`、`assistant:use`；**不含**任何写操作与系统管理权限 |

> 说明：上述 `module:*` 仅表示“授予该模块列出的全部显式权限”，初始化落库时写入显式编码，不使用通配编码。

#### 3.3.2 演示账号

| 用户名 | 密码 | 角色 | 说明 |
|-------|------|------|------|
| `admin` | `123456` | `admin` | 已有，超级管理员 |
| `operator` | `123456` | `operator` | 新增，运营人员 |
| `viewer` | `123456` | `viewer` | 新增，只读访客 |

#### 3.3.3 种子数据与已有数据同步

- 更新 `init_data.py` 的 `ROLE_DEFS`、`PERM_DEFS`、角色-权限映射与演示账号创建逻辑。
- **兼容已有数据库**：当前本地 `chenguang.db` 已存在用户（`seed_auth` 遇到已有用户会直接 return）。需要提供幂等的同步逻辑（可在 `init_data.py` 增加同步函数并由 `bootstrap_db.py` 调用，或启动时执行）：
  1. 按 3.2.3 权限目录补齐缺失权限（按 `code` 唯一），更新内置权限的 `name`/`description`；
  2. 为 `admin` 角色补齐全部内置权限；为 `operator`、`viewer` 补齐/同步内置权限（仅处理内置角色与内置权限，不触碰用户自定义的角色/权限/授权）；
  3. 创建缺失的演示账号 `operator`（角色 `operator`）与 `viewer`（角色 `viewer`）；
  4. 对旧的种子权限编码（如 `user:list`、`role:list`、`permission:list`、`agent:*` 等）不再作为权威编码，若历史库中仍存在，可在同步说明中做映射/清理（至少确保新编码已生效，旧编码不再被接口依赖）。
- 同步逻辑必须可重复执行（幂等），不产生重复数据。
- 不使用破坏性全库重建；已有业务数据不受影响。

**旧权限编码迁移规则**（用于已有数据库一次性升级，不适用于全新初始化）：

| 旧种子编码 | 迁移后的新权限 |
|-----------|---------------|
| `user:list` | `user:read` |
| `user:create` / `user:update` / `user:delete` | 编码保持不变（已在新目录中） |
| `role:list` | `role:read` |
| `role:assign` | `role:assign_permission` |
| `permission:list` | `permission:read` |
| `agent:*` | `agent:read`、`agent:create`、`agent:update`、`agent:delete`、`agent:publish` |
| `model:*` | `model:read`、`model:create`、`model:update`、`model:delete` |
| `prompt:*` | `prompt:read`、`prompt:create`、`prompt:update`、`prompt:delete`、`prompt:publish` |
| `knowledge:*` | `knowledge:read`、`knowledge:create`、`knowledge:update`、`knowledge:delete` |
| `tool:*` | `tool:read`、`tool:create`、`tool:update`、`tool:delete` |

- 迁移执行步骤（检测到旧编码存在时执行一次）：
  1. 按 3.2.3 补齐缺失的新权限；
  2. 对所有引用了旧编码的角色（包括自定义角色），按上表授予等价新权限；
  3. 将内置角色的权限集合设置为 3.3.1 定义的权威映射（例如旧 `operator` 上遗留的 `user:list`/`role:list`/`permission:list` 会被清理，替换为运营人员的业务权限）；
  4. 删除旧的不在新目录中的权限记录及其剩余关联；
  5. 之后再次执行同步时，若已无旧编码，只**补齐缺失**的内置权限、内置角色和演示账号，**不覆盖**管理员后续对角色权限的调整。
- 旧编码只做等价映射并清理，不作为接口依赖；同步后任意接口只认 3.2.3 的新编码。

#### 3.3.4 内置角色/权限保护与同步边界

- 内置角色：`admin`、`operator`、`viewer`。
  - 内置角色**不可删除**（后端 `DELETE /roles/{id}` 拒绝并返回业务错误，前端隐藏/禁用删除按钮）。
  - 角色创建后 `code` 不可修改（现有 `RoleUpdate` 已不包含 `code`）。
  - `admin` 角色不可被编辑权限/删除，其“拥有全部权限”的语义由超级管理员与 `admin` 角色直通规则保证。
  - `operator`、`viewer` 的权限允许管理员在角色管理页调整；调整后的结果在下一次请求立即生效，后续重复执行同步逻辑**不得**把它重置回初始映射（仅首次从旧编码升级时按 3.3.1 写入权威映射）。
- 内置权限：3.2.3 权限目录中的权限记录为内置权限。
  - 内置权限**不可删除**（删除会导致对应接口除超管外全部不可用）；`code` 不可修改；`name`/`description` 允许修改。
  - 管理员可以新增自定义权限并分配给角色。
- 演示账号：`operator`、`viewer` 若已存在则不重置其密码/状态；仅缺失时创建。

### 3.4 前端权限联动

#### 3.4.1 用户与权限状态

- 新增用户/权限状态管理（如 `AuthContext` + `usePermission()` hook）：
  - 登录成功后：保存 token → 调用 `GET /api/v1/users/me` → 存入当前用户、角色、权限集合、`is_superuser`。
  - 应用启动/刷新时：若存在 token，加载 `/users/me`；加载失败（401 等）时清理状态并跳转 `/login`。
  - 退出登录：清理 token、用户/权限状态（localStorage 与内存），跳转 `/login`。
- `hasPermission(code: string): boolean` 判断规则与后端一致：`is_superuser` 为真或权限含 `*` 时恒为真；支持 `模块:*` 通配。
- 顶部用户信息区域可展示当前用户名与角色名称。

#### 3.4.2 菜单与路由控制

侧边栏菜单及对应路由所需权限如下：

| 菜单/路由 | 所需权限 |
|-----------|---------|
| 工作台 `/` | 登录即可 |
| 智能助手 `/assistant`（后续新增页面） | `assistant:use` |
| Agent管理 `/agents`（含 create/:id/edit/test/versions/monitor） | `agent:read` |
| 模型管理 `/models`（含 create/providers/test 等） | `model:read` |
| Prompt管理 `/prompts`（含 create/versions） | `prompt:read` |
| 知识库 `/knowledge`（含 create/:id/documents/segments/test） | `knowledge:read` |
| 工具管理 `/tools`（含 create/:id） | `tool:read` |
| 对话日志 `/conversations` | `conversation:read` |
| 数据统计 `/analytics` | `analytics:read` |
| 系统管理分组（仅当至少有一个子菜单有权限时显示） | 以下子项任一 |
| └ 用户管理 `/system/users` | `user:read` |
| └ 角色管理 `/system/roles` | `role:read` |
| └ 权限管理 `/system/permissions` | `permission:read` |
| └ API密钥 `/system/api-keys` | `api_key:read` |
| └ 审计日志 `/system/audit` | `audit:read` |
| └ 告警规则 `/system/alerts` | `alert:read` |
| └ 系统配置 `/system/settings` | `setting:read` |
| 个人中心 `/profile`、个人设置 `/settings` | 登录即可 |

- 无权限的菜单项**不渲染**（隐藏）；系统管理分组在无任何可见子项时整组隐藏。
- 路由守卫：
  - 未登录 → 跳转 `/login`（沿用 `AuthGuard`）。
  - 已登录但缺少路由所需权限 → 重定向 `/403`（无权限页面，展示提示与“返回首页”按钮）。
  - 直接输入 URL 访问无权限页面同样拦截。
- 子路由（如 `/agents/create`、`/settings` 等）按所属主模块权限控制；例如访问 `/agents/create` 需要 `agent:read`（页面内创建按钮另需 `agent:create`），或按实际页面操作叠加校验。

#### 3.4.3 按钮/操作级控制

- 列表/详情页中的操作按钮按权限控制显隐（无权限则不渲染）：
  - 创建：`模块:create`
  - 编辑/修改/启动/停止/启用/禁用/配置保存/测试：`模块:update`（Prompt/Agent 的发布、回滚使用 `模块:publish`）
  - 删除：`模块:delete`
  - 用户分配角色：`user:assign_role`
  - 角色分配权限：`role:assign_permission`
- 示例：
  - Agent 列表页“创建 Agent”按钮需要 `agent:create`；编辑/启停需要 `agent:update`；删除需要 `agent:delete`；发布/回滚入口需要 `agent:publish`。
  - 用户管理页“新建用户”需要 `user:create”，“分配角色”需要 `user:assign_role`，“删除”需要 `user:delete`。
  - 角色管理页“分配权限”需要 `role:assign_permission` 等。
- 若后端因权限不足返回 403（例如权限刚被回收），页面展示“无权限执行此操作”的提示并保留当前页面，不崩溃。

#### 3.4.4 权限页面与角色页面体验（沿用并补充）

- 角色管理页（`/system/roles`）分配权限时，权限列表按模块分组展示（按权限编码前缀 `模块` 分组，显示中文模块名），支持按模块勾选；保存后后端权限立即生效。
- 权限管理页（`/system/permissions`）支持权限 CRUD 与搜索；新建权限时提示编码格式为 `模块:操作`（如 `agent:read`）。
- 用户管理页（`/system/users`）支持给用户分配/调整角色。

### 3.5 RBAC 验收标准

1. **认证**
   - 登录成功后可获取 token；携带 token 请求 `/api/v1/users/me` 返回 `id/username/email/is_superuser/roles/permissions`。
   - 未携带 token、伪造/过期 token、被禁用用户访问受保护接口返回业务码 401，前端自动清理登录态并跳转 `/login`。
   - 登录失败错误码保持现有语义，不误跳 401 流程。
2. **后端授权**
   - 遍历 3.2.4 映射表中所有受保护接口：无权限用户访问返回业务码 403；有对应权限用户访问正常通过。
   - `admin`（`is_superuser=true`）与拥有 `admin` 角色的用户访问任意受保护接口均放行。
   - 权限变更（给角色增删权限、给用户改角色）后，用户下一次请求立即按新权限生效（无需重新登录）。
   - 公开接口（health/docs/captcha/login）在未登录状态下仍可访问。
   - 权限匹配支持精确、`*`、`模块:*`。
3. **初始化数据**
   - 全新数据库初始化后存在 3 个内置角色（`admin`/`operator`/`viewer`）、3.2.3 全部权限、3 个演示账号，角色权限映射符合 3.3.1。
   - 已有数据库执行同步逻辑后结果一致；重复执行不产生重复数据，不删除用户自定义数据。
4. **前端联动**
   - 使用 `viewer / 123456` 登录：仅看到有只读权限的菜单、无创建/编辑/删除/发布按钮；直接输入 `/system/users` 等 URL 被重定向 `/403`。
   - 使用 `operator / 123456` 登录：可看到并使用业务模块完整操作（已实现真实后端接口的页面），看不到“系统管理”分组；输入系统管理 URL 重定向 `/403`。
   - 使用 `admin / 123456` 登录：可看到全部菜单和操作，所有已有后端实现的页面正常；仅前端 mock 的页面（对话日志、数据统计、API密钥、审计日志、告警规则、系统配置）不要求本期对接真实接口，只验证菜单可见性、路由守卫与权限点控制，其自身功能保持现状。
   - 后端返回 403 时页面给出“无权限执行此操作”提示。
   - 内置角色 `admin`/`operator`/`viewer` 在前端无删除入口、后端删除被拒绝；`operator`/`viewer` 的权限调整保存后重新加载仍保留。
5. **回归**
   - 现有后端 pytest 用例全部通过（新增权限相关用例通过）。
   - 前端 `npm run lint` 通过，开发模式下上述三种账号验收路径正常。
   - **构建基线说明**：当前仓库 `app` 的 `npm run build` 在既有 mock 数据/类型不匹配处（如 `services/mock/system.ts`、`services/mock/model.ts`）已存在 TypeScript 错误，属于历史遗留问题，不属于本期 RBAC 验收范围；本期不要求修复这些历史类型错误，也不以 `npm run build` 通过作为 RBAC 验收条件（如后续需要构建通过，另行排期修复）。
   - 原有登录/验证码/用户/角色/权限/业务模块功能不出现回归。

---

## 四、智能助手模块需求（后续实现）

> 本章节定义目标形态与边界，**不纳入本期开发排期**；后续迭代实现时以本章节为基础细化技术方案与任务拆分。

### 4.1 定位

- 面向所有已登录的平台用户，提供一个**通用 AI 对话助手**用于解疑答惑。
- 入口：侧边栏独立菜单“智能助手”，路由 `/assistant`，页面为聊天窗口形态；需要权限 `assistant:use`（内置角色 `admin`/`operator`/`viewer` 默认授予）。
- 调用平台已配置的大语言模型：使用 `models` 表中 `is_default=true` 且 `status=available` 的模型（所属供应商需配置有效 endpoint/api_key）；模型调用由后端完成，API Key 不得下发到浏览器。

### 4.2 功能需求

#### 4.2.1 MVP（P0）

1. **对话页面**
   - 独立页面 `/assistant`，包含消息列表区、输入框、发送按钮、清空/新对话按钮、加载中状态。
   - 支持多轮对话：同一会话内发送历史消息上下文给模型。
   - 支持 Markdown 内容渲染（代码块、列表、粗体等基础格式）。
   - 无可用默认模型时页面给出明确提示（如“当前没有可用模型，请联系管理员配置模型”），禁用发送。
2. **消息发送与流式输出**
   - 用户发送消息后，调用后端对话接口；模型回复以流式（SSE/分块）逐步展示，支持中途停止生成。
   - 发送中禁止重复提交同一条消息；空消息不允许发送。
   - 请求失败/超时/模型不可用时给出可读错误提示，允许重试。
3. **上下文与限制**
   - 仅在前端保留当前页面会话的对话消息（不持久化到数据库；刷新页面后会话清空）——作为 MVP 的明确范围。
   - 上下文长度处理：超出模型 `context_length` 时需截断或提示（实现时给出明确策略，至少不能导致后端异常）。
4. **权限与安全**
   - 页面路由与后端接口均要求 `assistant:use` 权限；未登录返回 401，无权限返回 403。
   - 后端代理调用模型，不暴露供应商 `api_key`；对输入长度做基本限制。
5. **后端接口（拟）**
   - `POST /api/v1/assistant/chat`：请求体包含对话消息列表（`messages: [{role, content}]`）；响应为 SSE 流式文本（或约定格式）；所需权限 `assistant:use`。
   - 由后端读取默认模型及其供应商配置，选择对应供应商协议（至少支持现有配置中的 OpenAI 兼容协议 / Anthropic 协议，按供应商 `type` 路由；实现时确定适配层结构）。
   - 具体 SSE 事件格式、错误码在后端实现方案中定义。

#### 4.2.2 后续演进（P1，不在 MVP 范围）

- 页面内切换可用模型（展示当前可用模型列表）。
- 结合知识库进行检索增强回答。
- 对话历史持久化与历史会话列表（可复用后续对话日志模块能力）。
- 绑定指定 Agent、工具调用、文件/图片上传、多模态能力。

### 4.3 智能助手验收标准（后续实现阶段使用）

1. 有 `assistant:use` 权限的用户从侧边栏进入 `/assistant`，选择默认模型进行多轮对话，回复流式展示且上下文连续。
2. 无 `assistant:use` 权限用户看不到菜单，直接访问 `/assistant` 被拦截至 `/403`，调用 `/api/v1/assistant/chat` 返回 403。
3. 未登录访问返回 401；页面无可用模型时给出提示且不会发起模型请求。
4. 浏览器网络请求/本地存储中不出现供应商 `api_key`。
5. 模型调用失败/超时有可读错误提示，不导致页面崩溃。

---

## 五、技术约束与实现影响面

### 5.1 现有技术栈（约束）

- 后端：Python（FastAPI、SQLAlchemy 2.0 异步、Pydantic v2、Alembic、SQLite 本地开发 + fakeredis、JWT HS256、bcrypt）。遵循现有分层：`api.py / service.py / repository.py / model.py / schema.py`。
- 前端：React 19 + TypeScript + Vite、React Router v7、Shadcn/Radix UI、Tailwind；`services` 层区分 `mock/` 与 `api/` 并由 `VITE_USE_MOCK` 切换。
- 响应格式、异常处理、依赖注入沿用现有约定（`ResponseSchema`、`BizException`、`get_db`、`get_current_user`）。
- 本地默认数据库 `chenguang.db` 已有测试数据；升级不得破坏现有用户/业务数据。

### 5.2 后端预期改动（RBAC 本期）

| 文件/位置 | 改动内容 |
|-----------|---------|
| `src/core/deps.py` | 扩展当前用户权限计算、权限匹配、`require_permission` 等依赖 |
| `src/core/permissions.py`（建议新增） | 权限编码常量/权限目录、通配匹配工具、超级管理员判定 |
| `src/modules/user/schema.py` | 新增/扩展 `UserMeRead`（含 roles、is_superuser、permissions） |
| `src/modules/user/api.py` | `/users/me` 返回扩展字段；各接口挂权限依赖 |
| `src/modules/role/api.py`、`permission/api.py`、`provider/api.py`、`model/api.py`、`prompt/api.py`、`knowledge/api.py`、`tool/api.py`、`agent/api.py` | 按 3.2.4 映射挂权限依赖 |
| `src/modules/role/service.py`、`src/modules/permission/service.py` | 内置角色/内置权限删除保护、admin 角色保护（按 3.3.4） |
| `init_data.py` | 更新内置角色/权限/演示账号种子；增加幂等同步逻辑与旧权限编码迁移（按 3.3.3） |
| `bootstrap_db.py` | 按需调用同步逻辑，保证已有库升级后权限数据一致 |
| `test/` | 新增/补充认证、权限校验、接口权限矩阵、种子同步的测试用例 |

### 5.3 前端预期改动（RBAC 本期）

| 文件/位置 | 改动内容 |
|-----------|---------|
| `app/src/services/api/client.ts` | 处理业务码 401（清 token 跳登录）/403（抛出可识别无权限错误） |
| `app/src/services/api/auth.ts` / `services/auth.ts` | 新增获取当前用户信息/权限的接口与 mock 对齐 |
| 新增权限/用户状态模块（如 `contexts/AuthContext.tsx` 或 `hooks/usePermission.ts`） | 登录/刷新加载 `/users/me`，提供 `usePermission` |
| `app/src/components/AuthGuard.tsx` / 新增权限路由守卫 | 未登录跳 `/login`；无权限路由跳 `/403` |
| 新增 403 页面及路由 `/403` | 无权限提示与返回首页 |
| `app/src/layouts/DashboardLayout.tsx` | 菜单/系统管理分组按权限隐藏；增加“智能助手”菜单入口（随助手实现） |
| 各业务页面（Agent/Model/Prompt/Knowledge/Tool/System 等） | 创建/编辑/删除/发布/分配等按钮按权限显隐 |
| `app/src/pages/system/Roles.tsx` / `Permissions.tsx` | 权限按模块分组展示、编码格式提示（体验补充）；内置角色/内置权限隐藏或禁用删除入口、`admin` 角色隐藏权限编辑入口 |
| 仅前端 mock 页面（Conversations/Analytics/API密钥/审计/告警/系统配置） | 仅接入菜单权限与路由守卫；本期不对接真实后端、不修复其历史 mock 类型错误 |

### 5.4 智能助手（后续实现）预期新增

- 后端：`src/modules/assistant/`（api/service/schema，模型调用适配层）及在 `src/main.py` 注册路由。
- 前端：`app/src/pages/assistant/` 页面、`app/src/services/assistant.ts`（api/mock）、路由 `/assistant`、侧边栏菜单入口。
- 具体技术设计在后续迭代的方案/计划中完成。

---

## 六、风险与应对

| 风险 | 影响 | 应对 |
|------|------|------|
| 现有接口较多，权限挂载遗漏 | 部分接口仍可越权访问 | 按 3.2.4 映射表逐项核对；增加接口权限矩阵测试（遍历路由确认均受保护）；上线前自查公开白名单外的所有 `/api/v1` 路由 |
| 旧种子权限编码与新目录不一致 | 已有数据库角色权限缺失/混乱 | 幂等同步逻辑补齐新权限与内置角色授权；不依赖旧编码；同步后验证 admin/operator/viewer 权限 |
| 前端 401 业务码与 HTTP 状态码约定不一致 | 现有 `ApiClient` 只判断 HTTP 401，可能不跳转登录 | 明确要求 `ApiClient` 解析响应 JSON 的 `code`；补充测试/手工验证 token 失效场景 |
| 权限缓存与实时生效冲突 | 修改权限后不生效或误放行 | 权限每次请求从数据库计算，不写入 JWT |
| 前端页面改动面大 | 遗漏按钮显隐或误隐藏 | 建立权限点与页面/按钮清单，逐页核对；按三种演示账号做验收 |
| 智能助手依赖外部模型可用性 | 后续实现时调用失败/超时 | MVP 明确错误提示与无模型降级提示；后端统一代理与错误映射，不暴露密钥 |

---

## 七、待确认事项（供评审）

以下为本 PRD 中的默认决策，若与你的预期不同请在评审时指出：

1. **授权方案**：采用 B 方案（后端接口级校验 + 前端菜单/路由/按钮联动），不做数据级权限。
2. **响应约定**：401/403 作为业务码放在统一响应 `code` 字段中（HTTP 状态码仍为 200），前端 `ApiClient` 按 `code` 处理。
3. **权限编码**：统一为 `模块:操作`（如 `agent:read`）；旧的 `user:list`、`agent:*` 等种子编码以新编码为准。
4. **内置角色与账号**：新增 `viewer` 只读角色与 `operator`、`viewer` 两个演示账号（密码均为 `123456`）；`operator` 拥有业务模块完整操作权限，`viewer` 仅只读。
5. **预留权限点**：API密钥、审计日志、告警规则、系统配置等前端已有 mock 页面但后端未实现的模块，本期只预留权限编码用于菜单控制。
6. **智能助手形态**：通用 AI 对话助手（侧边栏独立页面 `/assistant`），MVP 使用默认模型、支持多轮对话与流式输出，不持久化会话、不支持切换模型/知识库/工具（列为 P1）；开发排期在后续迭代。
7. **认证增强范围**：不增加 refresh token、服务端登出、密码找回等；保持现有验证码 + JWT 30 分钟机制，仅扩展 `/users/me` 返回权限信息并统一 401/403 处理。
8. **内置角色/权限保护与同步边界**（按 3.3.4）：内置角色不可删除，`admin` 角色权限不可修改，`operator`/`viewer` 权限可由管理员调整且后续同步不覆盖；内置权限不可删除；旧种子编码按 3.3.3 映射表一次性迁移后清理。
9. **自定义角色的读取依赖**（按 3.2.4 说明）：写操作不自动隐含读权限，自定义角色需同时授予所需的读取权限；内置角色已包含全部所需读取权限。
10. **前端构建基线**：当前 `npm run build` 存在历史遗留 TypeScript 错误（mock 数据/类型不匹配），本期不修复，不作为 RBAC 验收条件；mock-only 页面（对话日志/数据统计/API密钥/审计日志/告警规则/系统配置）不要求本期对接真实后端，仅验证权限菜单/路由控制。

---

## 八、变更记录

| 版本 | 日期 | 说明 |
|------|------|------|
| V2.0 | 2026-12-17 | 首版 PRD：新增 RBAC（认证 + 授权 B 方案）需求与智能助手（通用 AI 对话助手，后续实现）规划 |
