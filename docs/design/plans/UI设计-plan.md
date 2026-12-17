# UI设计（页面设计） Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 基于 V2 PRD 定义辰光Agent平台 RBAC 权限联动页面与智能助手页面的 UI/交互规范，并以现有 HTML + CSS + JavaScript 静态原型体系规划原型页面，为 React 实现提供统一视觉与交互依据。

**Architecture:** UI 分为两类交付物：① 静态原型页面（纯 HTML + CSS + 原生 JavaScript，放至 `docs/ui/`，用于设计评审与交互演示）；② React 实际页面（React + TypeScript + Tailwind + Shadcn/Radix，位于 `app/src/`）。本阶段（计划阶段）**只编写设计文档，不生成 HTML/CSS/JS 或 React 代码**，文档明确页面结构、组件、状态、权限与交互规则。

**Tech Stack:** 原型：HTML5 + CSS3 + 原生 JavaScript；实现：React 19 + TypeScript 5.9 + React Router 7 + Tailwind CSS 4 + Shadcn/Radix UI + lucide-react。

**Spec:** [docs/prd/PROJECT_SPEC_V2.md](../../prd/PROJECT_SPEC_V2.md)

## Global Constraints

- 仅 PC 端设计（推荐最小宽度 1280px，固定侧栏 240px）；**不做**鸿蒙/Android/iOS 移动端和微信小程序适配。
- 静态原型使用 HTML + CSS + JavaScript，无框架、无构建步骤，文件统一放在 `docs/ui/`，命名沿用 `v*_<module>.html`；现有原型：`v1_dashboard.html`、`v2_agents.html`、`v3_models.html`、`v4_prompts.html`、`v5_kb.html`、`v6_tools.html`、`v7_conversations.html`、`v8_analytics.html`、`v9_system.html`。
- 视觉基线沿用 `docs/ui/v9_system.html`：深色侧栏 `#0F172A`、侧栏文字 `#CBD5E1`、选中/强调 `#2563EB`、内容区背景 `#F1F5F9`、卡片 `#FFFFFF`、边框 `#E2E8F0`、主文字 `#1E293B`、次要文字 `#64748B`、成功 `#10B981`、警告 `#F59E0B`、危险 `#EF4444`；圆角 8/6/4px；基础字号 16px、行高 1.5；字体系统无衬线栈。
- 交互/可访问性原则参考 `docs/design/ui/ChenguangAgentDesign.md`（仅引用其交互/可访问性原则：表格行 hover `#F8FAFC`、操作按钮 hover 显示/图标化、删除二次确认、表单失焦校验、对比度 ≥ 4.5:1、`prefers-reduced-motion` 下弱化动画；该文件当前未纳入版本库，视觉基线以上述 `docs/ui/v9_system.html` 令牌为准，并忽略其移动端建议，本项目仅 PC）。
- 权限决定可见性：**无权限的菜单项不渲染**；无权限的操作按钮不渲染；无权限路由重定向 `/403`；后端返回业务码 403 时页面提示“无权限执行此操作”，不清除登录态（行为规则见授权模块计划）。
- 401（未登录/token 失效）由前端统一清理登录态并跳转 `/login`，页面不自行处理登录跳转。
- 本阶段不修改任何应用代码，也不新建 HTML/CSS/JS 原型文件；所有原型改造/新增页面作为 UI 设计阶段的任务记录在本文档。
- 仅前端 mock 的页面（对话日志、数据统计、API密钥、审计日志、告警规则、系统配置）本期只处理菜单与路由权限可见性，不改页面内部功能与视觉。

## Review Focus

1. **无权限菜单与系统管理分组**：`viewer` 不应看到系统管理分组；若用户仅有某个系统子菜单权限（如只有 `user:read`），系统管理分组应显示且只显示该子项；任何子项都无权限时整组隐藏。
2. **无权限操作入口**：`viewer` 在 Agent/模型/Prompt/知识库/工具/系统管理页面不应看到创建、编辑、删除、发布、启停等按钮；通过直接输入 URL 访问无权限页面应进入 `/403`。
3. **内置角色/权限保护提示**：`admin/operator/viewer` 角色与内置权限页面不出现可点击删除入口；`admin` 角色不出现权限分配编辑入口；如绕过前端调用接口被拒绝，页面显示后端返回的业务错误信息。
4. **登录态初始化与失效反馈**：刷新页面时在 `/users/me` 返回前不应闪烁或误跳 `/login`；token 失效时跳转登录且不进入“401 死循环”。
5. **智能助手关键状态**：无可用默认模型时输入框禁用并显示提示；流式生成中可点击“停止生成”；模型报错/超时显示可读错误并允许重试；长 Markdown 内容在消息区内换行/横向滚动，不撑破布局。

---

## 一、设计系统与布局基线

### 1.1 设计令牌（沿用现有原型）

| 令牌 | 值 | 用途 |
|------|----|------|
| `--sidebar-dark` | `#0F172A` | 左侧导航背景 |
| `--sidebar-text` | `#CBD5E1` | 侧栏文字/图标 |
| `--sidebar-active` | `#2563EB` | 侧栏选中项背景/激活指示 |
| `--main-bg` | `#F1F5F9` | 主内容区背景 |
| `--card` | `#FFFFFF` | 卡片/弹窗/表格背景 |
| `--border` | `#E2E8F0` | 边框、分割线 |
| `--text` | `#1E293B` | 主文字 |
| `--text-muted` | `#64748B` | 次要说明、占位文字 |
| `--accent` | `#2563EB` | 主按钮、链接、高亮 |
| `--accent-light` | `#DBEAFE` | 浅色强调背景（标签、头像） |
| `--success` | `#10B981` | 成功/启用状态 |
| `--warning` | `#F59E0B` | 警告/只读提醒 |
| `--danger` | `#EF4444` | 危险操作/错误 |
| 圆角 | `8px / 6px / 4px` | 卡片与弹窗 / 按钮与输入框 / 小标签 |
| 布局 | 侧栏 240px 固定；顶部面包屑栏高 56~64px；内容区 `padding: 24px`，最大宽度约 1200px | PC 桌面端 |

### 1.2 页面结构模板

- **登录页**：居中卡片（最大宽度约 420px），Logo + 平台名 + 登录表单（用户名、密码、验证码图片、刷新按钮、登录按钮、错误提示区）。
- **主布局**：左侧固定导航（Logo、平台功能菜单、系统管理分组、底部用户信息与下拉菜单）；右侧顶部面包屑栏 + `<main>` 内容区。
- **系统管理页面**：页面标题 + 副标题 + 右上操作按钮 + 搜索框 + 表格卡片 + 分页。
- **弹窗**：遮罩 `rgba(0,0,0,0.4)`；卡片居中；标题、表单/列表、右下“取消/保存”按钮；错误文字红色置于表单底部。
- **提示**：操作成功/失败使用轻量 Toast（右上角或顶部居中，3 秒自动消失）；权限不足 Toast 文案固定“无权限执行此操作”。

### 1.3 通用状态规范

| 状态 | 表现 |
|------|------|
| 加载中 | 表格/卡片骨架屏或居中加载圈；按钮 loading 文案（“保存中…”“登录中…”）；按钮禁用 |
| 空数据 | 表格中部空状态文案（如“暂无数据”） |
| 无权限按钮 | 不渲染（非禁用），避免用户误以为可申请解锁 |
| 接口 403 | 页内 Toast“无权限执行此操作”，保留当前页面与已填表单 |
| 接口 401 | 清理登录态，跳转 `/login`（由 ApiClient 统一处理） |
| 网络/服务错误 | 红色错误提示或 Toast，本次操作不改变页面数据 |

---

## 二、页面清单与权限可见性矩阵

### 2.1 菜单与路由权限矩阵

| 菜单/页面 | 路由 | 所需权限 | admin | operator | viewer |
|-----------|------|----------|-------|----------|--------|
| 工作台 | `/` | 登录即可 | 可见 | 可见 | 可见 |
| 智能助手（后续） | `/assistant` | `assistant:use` | 可见 | 可见 | 可见 |
| Agent管理 | `/agents` 及其子路由 | `agent:read` | 可见 | 可见 | 可见（只读） |
| 模型管理 | `/models` 及其子路由 | `model:read` | 可见 | 可见 | 可见（只读） |
| Prompt管理 | `/prompts` 及其子路由 | `prompt:read` | 可见 | 可见 | 可见（只读） |
| 知识库 | `/knowledge` 及其子路由 | `knowledge:read` | 可见 | 可见 | 可见（只读） |
| 工具管理 | `/tools` 及其子路由 | `tool:read` | 可见 | 可见 | 可见（只读） |
| 对话日志 | `/conversations` | `conversation:read` | 可见 | 可见 | 可见（只读） |
| 数据统计 | `/analytics` | `analytics:read` | 可见 | 可见 | 可见（只读） |
| 系统管理-用户管理 | `/system/users` | `user:read` | 可见 | 不可见 | 不可见 |
| 系统管理-角色管理 | `/system/roles` | `role:read` | 可见 | 不可见 | 不可见 |
| 系统管理-权限管理 | `/system/permissions` | `permission:read` | 可见 | 不可见 | 不可见 |
| 系统管理-API密钥 | `/system/api-keys` | `api_key:read` | 可见 | 不可见 | 不可见 |
| 系统管理-审计日志 | `/system/audit` | `audit:read` | 可见 | 不可见 | 不可见 |
| 系统管理-告警规则 | `/system/alerts` | `alert:read` | 可见 | 不可见 | 不可见 |
| 系统管理-系统配置 | `/system/settings` | `setting:read` | 可见 | 不可见 | 不可见 |
| 个人资料 | `/profile` | 登录即可 | 可见 | 可见 | 可见 |
| 账户设置 | `/settings` | 登录即可 | 可见 | 可见 | 可见 |
| 无权限页 | `/403` | 登录即可 | 可访问 | 可访问 | 可访问 |

### 2.2 按钮/操作可见性矩阵（主要页面）

| 页面 | 操作入口 | 所需权限 | 无权限表现 |
|------|----------|----------|------------|
| Agent列表 | “创建 Agent”按钮 | `agent:create` | 隐藏 |
| Agent列表/详情 | 启动/停止、编辑 | `agent:update` | 隐藏 |
| Agent列表/详情 | 删除 | `agent:delete` | 隐藏 |
| Agent详情/版本页 | 版本查看 | `agent:read`（路由） | 路由拦截至 `/403` |
| Agent版本页 | 发布/回滚 | `agent:publish` | 隐藏 |
| 模型列表 | “新建模型”按钮 | `model:create` | 隐藏 |
| 模型列表 | 编辑、模型测试入口 | `model:update` | 隐藏 |
| 模型列表 | 删除 | `model:delete` | 隐藏 |
| 供应商页 | 新建供应商 | `model:create` | 隐藏 |
| 供应商页 | 编辑、连接测试 | `model:update` | 隐藏 |
| 供应商页 | 删除 | `model:delete` | 隐藏 |
| Prompt列表/编辑页 | 新建（`prompt:create`）、编辑保存（`prompt:update`） | 按对应权限 | 隐藏对应按钮 |
| Prompt列表 | 发布 | `prompt:publish` | 隐藏 |
| Prompt列表/版本页 | 删除 | `prompt:delete` | 隐藏 |
| Prompt版本页 | 回滚 | `prompt:publish` | 隐藏 |
| 知识库列表 | 创建知识库 | `knowledge:create` | 隐藏 |
| 知识库列表/详情 | 编辑信息、配置保存、上传/删除/重试文档、编辑/删除分段 | `knowledge:update` | 隐藏对应按钮 |
| 知识库列表/详情 | 删除知识库 | `knowledge:delete` | 隐藏 |
| 知识库测试页 | 检索测试 | `knowledge:read` | 路由拦截（页面核心只读操作） |
| 工具列表 | 注册工具 | `tool:create` | 隐藏 |
| 工具列表/详情 | 启用/禁用、编辑、工具测试 | `tool:update` | 隐藏 |
| 工具列表/详情 | 删除 | `tool:delete` | 隐藏 |
| 用户管理 | 添加用户 | `user:create` | 隐藏 |
| 用户管理 | 分配角色 | `user:assign_role` | 隐藏 |
| 用户管理 | 删除 | `user:delete` | 隐藏 |
| 角色管理 | 创建角色 | `role:create` | 隐藏 |
| 角色管理 | 编辑角色 | `role:update` | 隐藏 |
| 角色管理 | 分配权限 | `role:assign_permission` | 隐藏；对 `admin` 角色隐藏/禁用（内置保护） |
| 角色管理 | 删除角色 | `role:delete` | 内置角色（admin/operator/viewer）隐藏；自定义角色需权限 |
| 权限管理 | 创建权限 | `permission:create` | 隐藏 |
| 权限管理 | 编辑权限 | `permission:update` | 隐藏 |
| 权限管理 | 删除权限 | `permission:delete` | 内置权限隐藏/禁用；自定义权限需权限 |

> 说明：`operator` 默认可执行所有业务模块操作（含业务模块的创建/编辑/删除/发布），无系统管理权限；`viewer` 仅可查看业务页面（无写操作按钮）。自定义角色按实际权限集合决定按钮显隐。

---

## 三、新增页面设计

### 3.1 无权限页面 `/403`

**路由：** `/403`（受 `AuthGuard` 保护，位于 `DashboardLayout` 内，保留侧边栏与顶部面包屑，便于用户切换其他有权限的页面）。
**权限：** 任意已登录用户可访问，不需要额外权限点。

**页面结构（文本线框）：**

```
+--------------------------------------------------------------------------+
| [侧栏]  | 顶部面包屑：首页 > 无权限                                      |
|         +----------------------------------------------------------------+
|         |                                                                |
|         |                         (锁/盾牌图标 64px, 警告色)                |
|         |                        403  无权限访问                          |
|         |              您没有访问该页面的权限，如需开通请联系管理员          |
|         |                                                                |
|         |                    [ 返回首页 ]  [ 返回上一页 ]                    |
|         |                                                                |
+---------+----------------------------------------------------------------+
```

**交互与状态：**
- 点击“返回首页”导航至 `/`。
- 点击“返回上一页”使用历史回退；若无可回退历史则回退到 `/`。
- 页面不显示具体权限编码给普通用户（可选小字“当前账号：username”）。
- 深色/浅色与主布局保持一致；无动画要求，仅保留淡入。

### 3.2 智能助手页面 `/assistant`（后续实现）

**路由：** `/assistant`；受 `PermissionRoute permission="assistant:use"` 与 `AuthGuard` 保护。
**菜单：** 侧边栏“平台功能”分组中新增“智能助手”（Bot/Sparkles 图标），位于“工作台”之后、“Agent管理”之前。

**页面结构（文本线框，PC 端）：**

```
+--------------------------------------------------------------------------------+
| [侧栏]           | 顶部面包屑：首页 > 智能助手                                     |
|                  +---------------------------------------------------------------+
|  工作台          |  +---------------------------------------------------------+  |
|  智能助手 (激活) |  | 智能助手                         [默认模型: xxx] [清空对话] |  |
|  Agent管理       |  +---------------------------------------------------------+  |
|  ...             |  |                                                         |  |
|                  |  |  [助手avatar]  你好，我是辰光智能助手，有什么可以帮你？     |  |
|                  |  |                  （欢迎语/空状态提示）                    |  |
|                  |  |                                                         |  |
|                  |  |                               [用户消息气泡，右对齐]     |  |
|                  |  |                                                         |  |
|                  |  |  [助手avatar]  助手回复气泡（支持 Markdown 渲染）           |  |
|                  |  |  ...                                                    |  |
|                  |  +---------------------------------------------------------+  |
|                  |  |  +---------------------------------------------------+  |  |
|                  |  |  | 输入框（多行自适应，placeholder：输入你的问题…）        |  |  |
|                  |  |  +---------------------------------------------------+  |  |
|                  |  |  0/8000 字                             [ 发送 ] / [ 停止生成 ] |  |
|                  |  +---------------------------------------------------------+  |
+------------------+---------------------------------------------------------------+
```

**界面组件与规格：**

| 区域 | 规格与交互 |
|------|------------|
| 顶部栏 | 左侧标题“智能助手”+ 说明小字（“基于平台默认模型的通用对话助手”）；右侧显示当前默认模型名称 Badge（数据来自 `GET /api/v1/assistant/model`，无可用模型时显示“未配置模型”）、清空对话按钮（仅有消息时可用） |
| 消息列表 | 最大宽度约 960px 居中；用户消息右对齐蓝色浅底气泡；助手消息左对齐白色卡片气泡带头像；自动滚动到最新消息；支持 Markdown（标题、列表、代码块、行内代码、粗体、链接）；代码块横向滚动，不撑破布局；禁止渲染原始 HTML（防 XSS）；MVP 使用最小自研安全 Markdown 渲染（先对所有文本做 HTML 转义，再转换基础语法），**不新增第三方依赖** |
| 空状态 | 居中显示助手头像 + 欢迎语 + 一句使用提示（如“你可以问我平台功能、技术问题或日常疑问”）；不展示无关营销内容 |
| 输入区 | 多行 textarea，随内容自适应高度（上限约 160px），Enter 发送、Shift+Enter 换行；底部显示字数计数 `0/8000`；空白消息不可发送；生成中隐藏“发送”显示“停止生成” |
| 无可用模型状态 | 页面加载时调用 `GET /api/v1/assistant/model`；`available=false` 时在页面顶部/消息区展示提示条：“当前没有可用模型，请联系管理员配置模型”；输入框与发送按钮禁用；清空对话仍可用 |
| 生成中状态 | 助手消息气泡内显示流式追加文本 + 光标/加载指示；顶部提示“正在生成…”；可点击“停止生成”中止请求并保留已生成内容 |
| 错误状态 | 请求失败/超时：在对应助手消息气泡位置展示可读错误（如“模型调用失败，请稍后重试”）+ “重试”按钮；不丢失用户已发送消息；不弹系统 alert |
| 清空对话 | 点击后清空当前页面消息与错误状态，回到空状态；如正在生成则先中止请求 |
| 响应式 | 仅 PC；窗口宽度 ≥ 1024px 时保持侧栏+内容布局；窄于 1024px 时允许侧栏折叠/内容区横向最小宽度 768px，不做移动端专门布局 |

**组件拆分（React 实现参考，后续阶段）：** 页面组件 `Chat.tsx`；内部拆分 `MessageList`、`MessageBubble`（Markdown 渲染）、`ChatInput`、`EmptyState`、`ModelUnavailableBanner`；状态：`messages`、`input`、`streaming`、`error`、`activeModelName`（如后端返回）。

**静态原型规划：**

| 文件 | 状态 | 内容 |
|------|------|------|
| `docs/ui/v10_assistant.html` | 新增（UI 设计阶段制作） | 智能助手聊天页静态原型：完整侧栏（智能助手为激活项）+ 消息气泡（含一段 Markdown 回复）+ 输入框 + 发送/停止状态切换（原生 JS 演示发送本地模拟消息、输入字数、清空对话、无模型提示切换演示） |
| `docs/ui/v11_forbidden.html` | 新增（UI 设计阶段制作） | 403 无权限页面静态原型：保留侧栏 + 403 卡片 + 返回首页/上一页按钮（原生 JS 演示按钮跳转） |

---

## 四、现有页面改造设计

### 4.1 登录页 `/login`（认证模块）

**位置：** `app/src/pages/Login.tsx`。现有结构保持不变（Logo、平台名、卡片表单、用户名/密码/验证码/刷新/登录按钮/错误提示/版权）。

**改造点：**
- 登录成功后显示状态“正在加载用户信息…”（按钮 loading），调用 `authService.getCurrentUser()` 获取 `UserMe` 并写入 `AuthContext` 后再 `navigate('/')`。
- 若登录成功但获取当前用户失败：显示错误提示“登录成功但用户信息加载失败，请重试”，不跳转（401 由 `ApiClient` 清理 login token；网络/5xx 保留 token，可由重试/刷新恢复）。
- **AuthGuard 加载/错误态**：有 token 刷新受保护页面时显示轻量加载占位；`/users/me` 返回 401 时清理登录态并跳转登录页；网络异常/5xx 时显示“加载用户信息失败，请重试”与重试按钮（保留 token，不跳转登录页）。
- 错误提示区域沿用现有红色边框卡片；区分登录失败业务错误与网络错误。
- 验证码图片加载失败时保留刷新按钮与可点击刷新区域；点击验证码图片/刷新按钮重新拉取。
- 初始进入登录页时：若已存在 token，由 `AuthContext` 初始化拉取 `UserMe`，成功则跳转 `/`，失败则清理 token 并停留在登录页（避免闪现循环）。
- 不增加“记住我”“忘记密码”“第三方登录”等入口（非目标）。

### 4.2 主布局侧栏与用户区

**位置：** `app/src/layouts/DashboardLayout.tsx`。

**改造点：**
- `menuItems` 每项增加 `permission` 字段（工作台无权限要求；Agent/模型/Prompt/知识库/工具/对话日志/数据统计分别对应 `模块:read`；智能助手为 `assistant:use`）。
- `systemMenuItems` 每项增加权限（`user:read`、`role:read`、`permission:read`、`api_key:read`、`audit:read`、`alert:read`、`setting:read`）。
- 渲染前按 `hasPermission` 过滤；系统管理分组在过滤后为空时整体不渲染（同时隐藏现有“系统设置”静态分组标题）。
- 底部用户区：显示当前登录用户名/邮箱及角色名称（取自 `AuthContext.user`，不再使用硬编码“管理员/admin@example.com”；位置为现有侧栏底部用户区，对应 PRD 3.4.1 的用户信息区域说明）；无头像图片时使用用户名首字符生成渐变头像；退出登录调用 `authService.logout()` 并清理 `AuthContext` 后跳转 `/login`。
- 面包屑：`getBreadcrumbs` 增加 `/403` → “无权限”的路由标签映射；智能助手实现时补充 `/assistant` → “智能助手”。
- 当前路径无权限时的高亮：路由守卫已跳转 `/403`，侧栏保持按权限过滤后的菜单。

### 4.3 系统管理-用户管理 `/system/users`

**位置：** `app/src/pages/system/Users.tsx`（真实后端模式；mock 模式保持兼容但本期验收以真实 API 为准）。

**改造点：**
- “添加用户”按钮：需要 `user:create`，否则不渲染。
- 行操作“分配角色”按钮：需要 `user:assign_role`，否则不渲染；打开对话框还需 `role:read`、`user:read`（由权限矩阵/后端校验兜底）。
- 行操作“删除”按钮：需要 `user:delete`，否则不渲染。
- 用户列表/搜索/翻页只读展示：路由需要 `user:read`。
- 分配角色弹窗：复用现有复选框列表；保存成功提示“角色分配成功”，失败（含 403）展示错误信息。
- 角色列：本期不新增用户列表角色列（现有 `/users/search` 未返回 `roles`，保持现有列，避免扩大接口范围）。

### 4.4 系统管理-角色管理 `/system/roles`

**位置：** `app/src/pages/system/Roles.tsx`。

**改造点：**
- “创建角色”按钮：需要 `role:create`。
- 行操作“编辑”：需要 `role:update`。
- 行操作“分配权限”：需要 `role:assign_permission`；对内置 `admin` 角色不渲染/禁用（内置保护，前端使用 `app/src/lib/permissions.ts` 的 `BUILTIN_ROLE_CODES` 判断）。打开弹窗还需要 `permission:read`。
- 行操作“删除”：需要 `role:delete`；内置角色（`admin`、`operator`、`viewer`）不渲染删除按钮（并显示“内置”徽标，如灰底标签）。
- 分配权限弹窗改造（PRD 3.4.4）：
  - 权限列表按模块分组（`agent`、`model`、`prompt`、`knowledge`、`tool`、`conversation`、`analytics`、`assistant`、`user`、`role`、`permission`、`api_key`、`audit`、`alert`、`setting`），每组显示中文模块名与权限数量，支持组级全选/取消。
  - 每个权限项显示：复选框 + 中文名称 + 权限编码（浅色小字），保持弹窗可滚动（最大高度约 60vh）。
  - 保存按钮 loading；成功后刷新角色列表并关闭弹窗；失败显示错误文案（如 403“无权限执行此操作”）。
  - 弹窗最大宽度 640px；分组卡片纵向排列、每项单列显示（避免窄屏挤压），列表区可滚动。
- 角色列表新增“内置”徽标：`admin`/`operator`/`viewer` 显示中性灰徽标；权限显示数量标签（权限数量）。

### 4.5 系统管理-权限管理 `/system/permissions`

**位置：** `app/src/pages/system/Permissions.tsx`。

**改造点：**
- 模块标签扩展 `getModuleTag` / `MODULE_COLORS` 映射，覆盖全部权限模块：`agent`、`model`、`prompt`、`knowledge`、`tool`、`conversation`、`analytics`、`assistant`、`user`、`role`、`permission`、`api_key`、`audit`、`alert`、`setting`。中文标签分别为：Agent、模型、Prompt、知识库、工具、对话、统计、智能助手、用户、角色、权限、API密钥、审计、告警、系统配置；颜色与现有彩色浅底标签风格一致。
- “创建权限”按钮：需要 `permission:create`；权限表单提示编码格式 `模块:操作`（如 `agent:read`），编码输入框编辑时禁用。
- 行操作“编辑”：需要 `permission:update`。
- 行操作“删除”：需要 `permission:delete`；内置权限（使用 `app/src/lib/permissions.ts` 导出的 `BUILTIN_PERMISSION_CODES` 判断，共 50 个编码）不显示删除按钮，并显示“内置”徽标。
- 权限列表展示增加编码复制/提示？非必需，保持现有表格列：ID、模块标签、编码、名称、描述、操作。
- 搜索/分页：沿用现有 `Pagination` 组件。

### 4.6 业务模块页面按钮权限化

统一模式：页面内使用 `usePermission()` 的 `hasPermission`（或 `<PermissionGate permission="...">`）包裹操作按钮；无权限时不渲染按钮。页面路由由 `PermissionRoute` 包裹（需 `模块:read`）。具体按钮与权限映射见 2.2 节。逐页改造清单：

| 页面文件 | 需权限化操作 |
|----------|--------------|
| `pages/agent/List.tsx` | 创建、启停、编辑、删除 |
| `pages/agent/Detail.tsx` | 编辑、启停、查看版本（只读入口保留）、回到列表 |
| `pages/agent/Versions.tsx` | 回滚/发布 |
| `pages/agent/Create.tsx` | 保存/创建提交按钮按 `agent:create`（新建）或 `agent:update`（编辑）控制；无权限时隐藏提交并提示（直接 URL 进入时） |
| `pages/agent/Test.tsx`、`Monitor.tsx` | 只读页面（路由需 `agent:read`），无额外写操作 |
| `pages/model/List.tsx` | 新建模型、编辑、删除、模型测试入口 |
| `pages/model/Providers.tsx` | 新建供应商、编辑、删除、连接测试 |
| `pages/model/Create.tsx`、`Test.tsx` | 保存/创建按 `model:create`/`model:update`；测试调用按 `model:update` |
| `pages/prompt/List.tsx` | 创建、发布、编辑、删除、版本入口 |
| `pages/prompt/Create.tsx` | 保存/发布按钮按 `prompt:create`/`prompt:update`/`prompt:publish` |
| `pages/prompt/Versions.tsx` | 回滚按 `prompt:publish` |
| `pages/knowledge/List.tsx` | 创建知识库、删除知识库 |
| `pages/knowledge/Create.tsx` | 创建提交按 `knowledge:create` |
| `pages/knowledge/Detail.tsx` | 配置保存、上传文档、删除文档、重试文档、分段编辑/删除按 `knowledge:update`；删除知识库按 `knowledge:delete` |
| `pages/knowledge/Documents.tsx`、`Segments.tsx` | 上传/删除/重试/编辑/删除按 `knowledge:update` |
| `pages/knowledge/Test.tsx` | 只读检索测试（路由 `knowledge:read`） |
| `pages/tool/List.tsx` | 注册工具、启用/禁用、编辑、删除 |
| `pages/tool/Detail.tsx` | 编辑、启用/禁用、测试、删除 |
| `pages/tool/Create.tsx` | 保存/创建按 `tool:create`/`tool:update` |

**全局错误处理 UI：** 所有页面捕获 `ApiError`（来自认证模块计划）：`code === 403` 时 toast“无权限执行此操作”；其他业务错误 toast 后端 `message`；按钮保持原状态避免重复提交。

### 4.7 仅前端 mock 页面

`pages/conversation/*`、`pages/analytics/*`、`pages/system/ApiKeys.tsx`、`Audit.tsx`、`Alerts.tsx`、`Settings.tsx`：
- 仅接入菜单权限过滤与路由守卫（基于表中权限编码）。
- 不改造页面内部按钮与接口逻辑；不修复其既有 mock 类型错误（PRD 已明确构建基线说明）。

---

## 五、静态原型（HTML + CSS + JavaScript）规划

### 5.1 原型范围与原则

- 原型用于 UI 评审与前端实现核对，不参与运行时、不引入 React/Vue 等框架。
- 每个原型为单文件 HTML（内联 CSS 与原生 JS），依赖零外部资源或仅使用内联 SVG 图标，保证离线可打开。
- 侧栏与顶栏结构与现有 `v1~v9` 原型一致；颜色变量直接使用 `:root` 令牌。
- 原型中的权限演示可通过顶部/角落的“切换角色（admin/operator/viewer）”下拉或 URL 参数模拟（纯前端 JS 切换显示），便于评审三种账号的界面差异；不连接后端、不引入真实 token。
- 原型仅覆盖 PC 分辨率（1440×900 为主），不做移动端媒体查询断点以外的适配。

### 5.2 原型文件清单与变更说明

| 文件 | 操作 | 设计要点 |
|------|------|----------|
| `docs/ui/v9_system.html` | 更新（UI 设计阶段） | 在现有系统管理原型上补充：① 用户/角色/权限页面的按钮权限隐藏态演示（角色切换器）；② 角色管理“内置”徽标、删除按钮隐藏、分配权限弹窗按模块分组与组级全选；③ 权限管理新增模块标签颜色（智能助手、用户、角色、权限、API密钥、审计、告警、系统配置）；④ 权限编码格式提示 `模块:操作` |
| `docs/ui/v2_agents.html`、`v3_models.html`、`v4_prompts.html`、`v5_kb.html`、`v6_tools.html` | 更新（UI 设计阶段） | 各页面顶部增加角色切换器（admin/operator/viewer），原生 JS 按权限显隐创建/编辑/删除/发布/启停等按钮；侧栏无权限菜单隐藏；不改变原布局与组件样式 |
| `docs/ui/v1_dashboard.html`、`v7_conversations.html`、`v8_analytics.html` | 更新（UI 设计阶段） | 侧栏加入“智能助手”菜单项（占位链接 `#`）；按角色切换器隐藏无权限菜单（conversation/analytics 对应只读可见） |
| `docs/ui/v10_assistant.html` | 新增（UI 设计阶段） | 智能助手聊天页原型：完整侧栏（智能助手激活）+ 消息列表（欢迎语、用户气泡、助手 Markdown 回复）+ 输入区（字数计数、Enter 发送、Shift+Enter 换行）+ 发送/停止切换 + 清空对话 + 无可用模型提示态切换（JS 演示） |
| `docs/ui/v11_forbidden.html` | 新增（UI 设计阶段） | 403 无权限页面原型：侧栏 + 面包屑“首页 > 无权限” + 403 锁图标/标题/说明 + “返回首页”“返回上一页”按钮 |

> 本计划阶段**不创建/修改上述 HTML 文件**，仅登记为 UI 设计阶段任务；后续由 UI 设计人员用上述静态页面工具（HTML+CSS+JS）产出后，与对应 React 页面实现对照验收。

### 5.3 原型交互评审清单

- 侧栏菜单按角色显隐正确；系统管理分组无权限时隐藏。
- 无权限按钮不出现；有权限按钮位置与原页面一致，不引起布局跳动。
- 内置角色/权限徽标、删除隐藏、分配权限按模块分组与组级全选交互可演示。
- 403 页面离线打开、按钮可跳转（原型内可跳回 `v1_dashboard.html`）。
- 智能助手原型：输入框自适应高度、字数计数、发送后追加消息气泡、生成中切换“停止生成”、清空对话恢复空状态、无模型提示禁用输入、长代码块横向滚动。

---

## 六、任务分解（UI 设计与后续实现）

### Task 1: 固化 UI 设计规范与权限可见性矩阵

**Files:**
- Create: `docs/design/plans/UI设计-plan.md`（本文件）
- Modify: 无（本阶段文档）
- 后续实现参考: `app/src/layouts/DashboardLayout.tsx`、`app/src/App.tsx`

**Interfaces:**
- Consumes: `docs/prd/PROJECT_SPEC_V2.md` 3.4 前端权限联动、3.5 验收标准；认证/授权模块计划的 `usePermission`、`PermissionRoute`、`PermissionGate`
- Produces: 页面权限矩阵、按钮权限矩阵、设计令牌与通用状态规范

- [ ] **Step 1: 核对权限矩阵与 PRD 3.4.2 / 3.4.3**

逐项核对 2.1 菜单路由矩阵、2.2 按钮矩阵与 PRD 菜单/操作权限描述一致，无遗漏。

- [ ] **Step 2: 核对设计令牌与现有原型一致**

对照 `docs/ui/v9_system.html` 与 `docs/design/ui/ChenguangAgentDesign.md` 核查颜色、间距、圆角、无障碍要求。

- [ ] **Step 3: 评审 UI 规范**

并入两份独立评审（AI-Review-Agent / My-Review-Agent）检查；修复发现的问题后进入后续文档提交。

### Task 2: 新增页面原型设计规范（403 与智能助手）

**Files:**
- Create（UI 设计阶段产出）: `docs/ui/v11_forbidden.html`
- Create（UI 设计阶段产出）: `docs/ui/v10_assistant.html`
- 实现参考（后续阶段）: `app/src/pages/Forbidden.tsx`、`app/src/pages/assistant/Chat.tsx`、`app/src/pages/assistant/index.ts`

**Interfaces:**
- Consumes: 本文件 3.1、3.2 节线框与状态规范
- Produces: 两个静态原型的页面结构、交互与状态（供实现阶段对照）

- [ ] **Step 1: 按 3.1 节线框制作 403 静态原型**

产出 `docs/ui/v11_forbidden.html`：侧栏 + 顶部面包屑 + 居中 403 卡片 + 返回首页/上一页按钮（原生 JS 跳转）。

- [ ] **Step 2: 按 3.2 节线框制作智能助手静态原型**

产出 `docs/ui/v10_assistant.html`：涵盖空状态、用户/助手气泡、Markdown 回复、流式生成态、停止生成、清空对话、无支持模型提示禁用状态。

- [ ] **Step 3: 原型评审**

按 5.3 节清单手工验证两个原型的全部交互状态，记录缺陷并修复。

### Task 3: 系统管理页面原型与实现规范（用户/角色/权限）

**Files:**
- Create（UI 设计阶段产出）: 更新 `docs/ui/v9_system.html`
- 实现参考（后续阶段）: `app/src/pages/system/Users.tsx`、`Roles.tsx`、`Permissions.tsx`

**Interfaces:**
- Consumes: 授权模块计划的权限编码、内置角色/权限保护规则；本文件 4.3~4.5 节
- Produces: 系统管理三页面的权限按钮显隐、内置徽标、权限分组弹窗的 UI 规范

- [ ] **Step 1: 补充角色管理页面视觉规范**

在 `docs/ui/v9_system.html` 中补充角色列表“内置”徽标、内置角色隐藏删除/分配权限编辑入口、分配权限弹窗按模块分组与组级全选的界面示例。

- [ ] **Step 2: 补充权限管理页面视觉规范**

扩展模块标签颜色映射与中文模块名；增加内置徽标、隐藏删除、权限编码格式提示的界面示例。

- [ ] **Step 3: 补充用户管理页面与角色切换演示**

用户管理操作按钮权限隐藏演示；完成三角色切换器交互，验证 admin/operator/viewer 视图差异。

- [ ] **Step 4: 视觉与交互评审**

按 5.3 节清单验证并修复布局跳动、对比度、hover/focus 等问题。

### Task 4: 业务模块页面原型与实现规范

**Files:**
- Create（UI 设计阶段产出）: 更新 `docs/ui/v2_agents.html`、`v3_models.html`、`v4_prompts.html`、`v5_kb.html`、`v6_tools.html`、`v1_dashboard.html`、`v7_conversations.html`、`v8_analytics.html`
- 实现参考（后续阶段）: 4.6 节列出的业务页面文件

**Interfaces:**
- Consumes: 本文件 2.2 按钮矩阵、4.6 逐页改造清单
- Produces: 各页面角色切换显隐演示，作为 React 页面按钮权限化实现依据

- [ ] **Step 1: 更新业务原型侧栏与角色切换器**

在 v1~v8 原型中加入智能助手菜单位与角色切换器，验证 viewer 无写操作按钮、operator 可见写操作但无系统管理菜单。

- [ ] **Step 2: 按页面清单核对按钮权限**

逐页核查 4.6 表格中每个按钮的权限编码与显隐规则；对 Create 页面的提交按钮单独验证新建/编辑权限。

- [ ] **Step 3: 评审并记录实现对照表**

输出原型与 React 页面对照说明（可附于本计划评审记录），确认后续实现阶段按同一规则执行。

### Task 5: 后续实现阶段的前端页面改造与验收（占位任务，后续执行）

**Files:**
- Modify: `app/src/App.tsx`、`app/src/layouts/DashboardLayout.tsx`、`app/src/pages/Login.tsx`、`app/src/pages/system/Users.tsx`、`Roles.tsx`、`Permissions.tsx`、`app/src/pages/agent/*`、`model/*`、`prompt/*`、`knowledge/*`、`tool/*`
- Create: `app/src/pages/Forbidden.tsx`

**Interfaces:**
- Consumes: 认证模块计划的 `AuthContext`、`usePermission`、`ApiError`；授权模块计划的 `PermissionRoute`、`PermissionGate`
- Produces: 按本计划矩阵完成权限显隐的 React 页面与 `/403` 页面

- [ ] **Step 1: 按授权模块计划实现路由守卫、菜单过滤与 403 页面**

完成 `PermissionRoute`、`PermissionRoute` 包裹路由、`DashboardLayout` 菜单过滤与顶部用户信息、`Forbidden.tsx`。

- [ ] **Step 2: 按 4.6 节逐页改造按钮权限**

使用 `hasPermission`/`PermissionGate` 控制所有操作按钮；捕获 `ApiError(403)` 显示统一 Toast。

- [ ] **Step 3: 按 4.3~4.5 节改造系统管理页面**

完成内置徽标/删除隐藏、权限分组弹窗、模块标签扩展、编码格式提示。

- [ ] **Step 4: 手工验收三种演示账号**

依次使用 `admin/123456`、`operator/123456`、`viewer/123456` 登录：核对菜单、按钮、URL 直达拦截、403 提示与页面布局；运行 `npm.cmd run lint` 通过。

---

## 七、计划自检清单

- [ ] 明确 PC-only，无移动端/鸿蒙/Android/iOS/微信小程序设计。
- [ ] 静态原型路线为 HTML + CSS + JavaScript，已给出文件清单与交互评审清单。
- [ ] 覆盖 RBAC 所有受影响页面与按钮，并与 PRD 权限矩阵一致。
- [ ] 覆盖登录页、403 页面、侧栏/顶栏用户区与系统管理三个页面改造。
- [ ] 覆盖智能助手页面（后续实现）的布局、状态、错误与无模型提示。
- [ ] 本阶段未编写任何 HTML/CSS/JS/React 代码文件。
