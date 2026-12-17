# 智能助手模块 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 定义智能助手模块（通用 AI 对话助手，**后续迭代实现**）的完整实施计划：后端 `/api/v1/assistant/chat` SSE 流式对话接口 + 默认模型/供应商适配层，前端 `/assistant` 聊天页面与流式渲染，权限点 `assistant:use`，无会话持久化 MVP 边界与验收标准。

**Architecture:** 前后端分离延续现有架构：前端新增 React 页面 `/assistant`（路由守卫 `PermissionRoute permission="assistant:use"`、侧栏菜单项），通过 `fetch` + `ReadableStream` 解析后端 SSE；后端新增 `src/modules/assistant/`（`api.py` / `schema.py` / `service.py` / `llm_adapter.py`），路由 `POST /api/v1/assistant/chat` 挂载 `require_permission("assistant:use")`，服务层从 `models` 读取 `is_default=true AND status='available'` 的默认模型并从 `model_providers` 读取对应供应商配置（`endpoint`、`api_key`、`type`），由 `llm_adapter` 以流式方式调用上游（OpenAI 兼容协议或 Anthropic 协议），将结果以 SSE 事件转发给前端；MVP 不新增数据库表、不持久化会话、不向前端暴露 API Key。

**Tech Stack:** 后端 FastAPI + SQLAlchemy 2.0 async + Pydantic v2 + httpx（`httpx.AsyncClient` 流式请求 + `StreamingResponse`）；前端 React 19 + TypeScript + React Router 7 + Tailwind + Shadcn/Radix UI + lucide-react；模型协议：OpenAI 兼容 `/chat/completions`（`stream: true`）与 Anthropic `/v1/messages`（`stream: true`）。

**Spec:** [docs/prd/PROJECT_SPEC_V2.md](../../prd/PROJECT_SPEC_V2.md)

## Global Constraints

- 本模块为**后续实现**范围：当前计划阶段只编写设计文档，不创建 Python/TypeScript 代码，不修改现有后端/前端代码。
- MVP（P0）范围：独立页面 `/assistant`、多轮对话（同页面会话内）、默认模型调用、Markdown 渲染、SSE 流式输出、停止生成、清空对话、无可用模型提示、错误提示与重试；**不做**会话持久化、模型切换、知识库检索、工具调用、Agent 编排、文件/图片上传、多模态（列为 P1 后续演进）。
- 访问控制：页面路由、侧栏菜单、后端全部 `/api/v1/assistant/*` 接口均要求权限 `assistant:use`；未登录返回业务码 401，已登录无权限返回业务码 403（“无权限执行此操作”）。`assistant:use` 已在内置权限目录且在 `admin`/`operator`/`viewer` 三个内置角色默认授权中。
- 模型调用由后端代理完成；`model_providers.api_key` 只在后端读取，禁止出现在任何 HTTP 响应、SSE 事件、前端状态或日志中。
- 默认模型选择规则：查询 `models` 中 `is_default = true 且 status = 'available'` 的模型；不存在或所属供应商缺少有效 `endpoint`/`api_key` 时：对话接口返回业务错误码 `60001`（“当前没有可用模型，请联系管理员配置模型”），模型探测接口返回 `available=false` 与原因。若存在多条 `is_default=true` 记录（异常数据），取 `id` 最小的一条并记录告警日志。
- 页面加载时通过 `GET /api/v1/assistant/model` 获取默认模型可用性与名称，用于顶部模型徽标与无可用模型禁用态。
- 对话接口响应为 SSE（`text/event-stream`）；在流开始**之前**的参数/业务错误（`60003/60001/60004`）使用统一 `ResponseSchema` + `BizException` 约定（HTTP 200，业务码）；流开始后的上游调用错误一律以 SSE `event: error` 发送（`60002`）。错误码定义：`60001` 当前没有可用模型、`60002` 模型调用失败，请稍后重试、`60003` 请求消息不合法、`60004` 上下文超出模型长度限制。Pydantic 字段类型/缺失导致的请求格式错误若由 FastAPI 标准校验返回 422，前端按“请求参数错误”通用提示处理；所有业务规则错误统一由 `validate_chat_request` 返回 60003。
- 请求消息约束：`messages` 非空，每条 `role ∈ {"user","assistant"}`、`content` 长度 1~8000 字符；单次请求消息条数上限 50（超出返回 60003）；最后一条须为 `user` 消息（否则 60003）。
- 上下文长度策略：以 `model.context_length` 的 80% 作为可用预算，按保守估算（每个中文字符/英文单词按 1 token，字符数近似；实现可细化）从最早的消息对开始丢弃，保留最后一条用户消息；若最后一条单独超限返回 60004。保留的消息总估算不超过预算。
- 前端仅 PC 端；聊天页面视觉与交互遵循 [UI设计-plan.md](./UI设计-plan.md) 3.2 节；静态原型文件规划为 `docs/ui/v10_assistant.html`（UI 设计阶段产出，本阶段不创建）。
- `VITE_USE_MOCK=false` 时前端走真实 API；mock 模式需提供可用 mock 流式实现以支持离线演示/开发，但不对接真实模型。
- 数据库 MVP 不新增表、不改表结构；仅读 `models`、`model_providers`（见 [数据库设计-plan.md](./数据库设计-plan.md)）。

## Review Focus

1. **无可用默认模型场景**：`is_default` 缺失/全部不可用/所属供应商无 `endpoint` 或 `api_key` 时，后端启动流前返回 `60001`，前端禁用输入并显示提示，不发起上游请求；不得 500 或暴露供应商密钥。
2. **流式中断与停止生成**：客户端点击“停止生成”/断开连接/上游超时或异常时，后端应正确关闭上游流并释放连接；前端保留已生成文本并恢复输入可编辑，不产生未捕获异常或页面崩溃。
3. **权限与未登录边界**：未登录调用 `/api/v1/assistant/chat` 返回 401；无 `assistant:use` 权限返回 403；前端无权限用户看不到“智能助手”菜单，直接访问 `/assistant` 进入 `/403`。
4. **上下文截断与请求校验**：超长对话按策略丢弃最早消息并保留最后一条用户消息；最后一条单条超限返回 60004；非法 `role`、空 `content`、空 `messages`、最后一条非 user 返回 60003；截断不导致后端异常。
5. **密钥与 Markdown 安全**：所有响应（普通 JSON 与 SSE）及前端网络请求中均不出现 `api_key`；助手回复中的原始 HTML 不被执行（禁用危险 HTML/脚本渲染），代码块长内容在消息区域内横向滚动不破坏布局。

---

## 一、模块边界与现状

### 1.1 范围清单

| 类别 | MVP（P0，本期计划覆盖） | 后续演进（P1，不在 MVP） |
|------|--------------------------|-----------------------------|
| 入口与权限 | 侧边栏“智能助手”菜单；路由 `/assistant`；`assistant:use` 权限；未登录 401/无权限 403 | — |
| 对话能力 | 同页面多轮上下文对话；默认模型；流式输出；停止生成；清空对话；Markdown 渲染 | 切换可用模型；知识库检索增强 |
| 会话存储 | 仅前端页面内存保存，刷新/清空后丢失 | 后端会话持久化、历史会话列表（复用后续对话日志模块） |
| 模型能力 | 默认模型 + 供应商适配（OpenAI 兼容 / Anthropic） | 绑定 Agent、工具调用、文件/图片上传、多模态 |
| 后端接口 | `POST /api/v1/assistant/chat`（SSE）、`GET /api/v1/assistant/model`（默认模型可用性/名称） | 模型列表、会话 CRUD 等 |

### 1.2 现有可用依赖（事实基线）

- 模型与供应商：`src/modules/model/model.py:LLMModel` 含 `model_id`、`provider_id`、`status`、`context_length`、`is_default`；`src/modules/provider/model.py:ModelProvider` 含 `type`、`endpoint`、`api_key`。`src/modules/model/service.py` 在创建默认模型时会取消旧默认，保证常规情况下至多一个默认模型。
- 权限基础设施：授权模块计划提供 `require_permission("assistant:use")`；`assistant:use` 已在 `src/core/permissions.py` 权限目录与三个内置角色映射中。
- 前端基础设施：`AuthContext`/`usePermission`/`PermissionRoute`（认证/授权模块计划）、`DashboardLayout` 菜单配置、`ApiClient` 业务码 401/403 处理、`App.tsx` 路由。
- 请求库：后端 `requirements.txt` 已包含 `httpx==0.28.1`；前端使用原生 `fetch` + `ReadableStream`（无需新增依赖；Markdown 渲染若引入轻量库需在实施阶段确认依赖，优先使用现有组件/最小安全渲染实现，本计划不新增第三方依赖约束）。
- 数据库：`models`、`model_providers` 表结构见数据库设计计划；MVP 不新增表。

---

## 二、架构设计

### 2.1 组件总览

```mermaid
flowchart LR
    subgraph FE["前端 app/"]
        Page["pages/assistant/Chat.tsx<br/>消息列表 / 输入 / 流式渲染 / 停止"]
        Service["services/assistant.ts<br/>USE_MOCK ? mock : api"]
        ApiSvc["services/api/assistant.ts<br/>fetch + SSE 解析 + AbortController"]
        Menu["DashboardLayout 菜单<br/>assistant:use"]
        Route["App.tsx /assistant<br/>PermissionRoute assistant:use"]
    end

    subgraph BE["后端 src/modules/assistant/"]
        API["api.py<br/>POST /api/v1/assistant/chat"]
        Schema["schema.py<br/>AssistantChatRequest / ChatMessage"]
        Svc["service.py<br/>校验 + 默认模型查询 + 上下文截断 + 流编排"]
        Adapter["llm_adapter.py<br/>OpenAI 兼容 / Anthropic 流式适配"]
    end

    DB[("models / model_providers")]
    LLM["上游模型服务"]

    Page --> Service --> ApiSvc -->|"POST SSE + Bearer token"| API
    API -->|"require_permission('assistant:use')"| Schema --> Svc
    Svc --> DB
    Svc --> Adapter -->|"HTTP 流式"| LLM
```

### 2.2 后端接口设计

#### 2.2.1 路由与依赖

- 新增 `src/modules/assistant/api.py`：`router = APIRouter(prefix="/assistant", tags=["智能助手"])`；在 `src/main.py` 中 `app.include_router(assistant_router, prefix="/api/v1")`。
- 端点：
  - `POST /api/v1/assistant/chat`（SSE 流式对话）；
  - `GET /api/v1/assistant/model`（查询当前默认模型可用性与显示信息，供页面初始化使用）。
  - 两个端点均挂载 `dependencies=[Depends(require_permission("assistant:use"))]`；依赖 `get_db` 注入 `AsyncSession`；`GET /assistant/model` 返回 `ResponseSchema[AssistantModelInfo]`（无可用模型时仍返回业务码 200，`available=false`，`reason` 为“当前没有可用模型，请联系管理员配置模型”）。
- 端点返回：成功时 `StreamingResponse`（`media_type="text/event-stream"`），响应头包含 `Cache-Control: no-cache`、`X-Accel-Buffering: no`；端点必须在构造 `StreamingResponse` **之前**完成请求业务校验与默认模型/上下文准备（`prepared = await svc.prepare_chat(...)`），使流开始前的业务/校验错误（`60001/60003/60004`）通过抛出 `BizException` 由现有全局异常处理器返回统一 JSON；流开始后的上游错误以 SSE `event: error` 发送。

#### 2.2.2 请求/响应 Schema（`src/modules/assistant/schema.py`）

| 类型/函数 | 字段/签名 | 约束与行为 |
|------|------|------|
| `ChatMessage` | `role: str`；`content: str` | 原始字段由业务校验函数检查 |
| `AssistantChatRequest` | `messages: list[ChatMessage]` | 原始字段；业务规则由 `validate_chat_request` 检查 |
| `validate_chat_request` | `(request: AssistantChatRequest) -> None` | 校验：`messages` 长度 1~50；每条 `role ∈ {"user","assistant"}`；`content.strip()` 长度 1~8000；最后一条 `role == "user"`；任一不满足抛 `BizException(code=60003, message="请求消息不合法")`；由端点在 `prepare_chat` 之前调用 |
| `AssistantModelInfo` | `available: bool`；`model_name: str \| None`；`model_id: str \| None`；`provider_type: str \| None`；`context_length: int \| None`；`reason: str \| None` | `GET /assistant/model` 响应数据；不包含 `api_key`/`endpoint` 等敏感字段 |

**SSE 事件格式（成功流）：**

| 事件 | data JSON | 说明 |
|------|-----------|------|
| `delta` | `{"content": "<增量文本>"}` | 模型增量内容；可多次 |
| `done` | `{"finish_reason": "stop" \| "length" \| "aborted"}` | 流正常结束（客户端中止时可为 aborted 或直接断开） |
| `error` | `{"code": 60002, "message": "模型调用失败，请稍后重试"}` | 流开始后的上游错误/超时；发送后结束流 |

> SSE 每帧格式：`event: <name>\ndata: <json>\n\n`（UTF-8）；服务端对空增量不发送。错误事件后不再发送 `done`（可发送 `error` 后直接结束）。

#### 2.2.3 服务与适配层接口

| 名称 | 签名/位置 | 行为 |
|------|-----------|------|
| `AssistantService.__init__` | `(db: AsyncSession)`（`service.py`） | 保存数据库会话 |
| `AssistantService.get_default_model_context` | `async () -> tuple[LLMModel, ModelProvider]` | 查询 `LLMModel.is_default == True` 且 `status == "available"` 按 `id` 升序第一条，并读取关联 `provider`（`lazy="selectin"`）；无记录或供应商缺 `endpoint`/`api_key` 抛 `BizException(code=60001, message="当前没有可用模型，请联系管理员配置模型")`；存在多条默认时取最小 `id` 并记录 warning 日志 |
| `AssistantService.get_model_info` | `async () -> AssistantModelInfo` | 复用默认模型查询逻辑但不抛异常：可用时返回 `available=true` 与 `model_name/model_id/provider_type/context_length`；不可用时返回 `available=false`、`reason="当前没有可用模型，请联系管理员配置模型"` 及其他字段 `None`（供 `GET /assistant/model`） |
| `AssistantService.prepare_messages` | `(messages: list[ChatMessage], context_length: int) -> list[dict[str, str]]` | 按 80% 预算从最早消息开始丢弃（保留最后一条 user 消息）；最后一条用户消息估算超预算抛 `BizException(code=60004, message="上下文超出模型长度限制")`；返回 `[{"role": m.role, "content": m.content}, ...]` |
| `PreparedChat` | dataclass（`service.py`） | 字段：`model: LLMModel`、`provider: ModelProvider`、`messages: list[dict[str, str]]` |
| `AssistantService.prepare_chat` | `async (messages: list[ChatMessage]) -> PreparedChat` | 调用 `get_default_model_context()` 与 `prepare_messages(messages, model.context_length)` 并返回 `PreparedChat`；在 `StreamingResponse` 构造前调用，使 60001/60004 以统一 JSON 返回 |
| `AssistantService.stream_chat` | `(prepared: PreparedChat) -> AsyncIterator[str]` | 调用 `stream_completion(prepared.provider, prepared.model, prepared.messages)` 逐块 yield SSE 帧；捕获上游异常/超时（`httpx.TimeoutException`、`httpx.HTTPError`、响应非 2xx 等）yield `event: error`（60002）；结束 yield `event: done` |
| `llm_adapter.stream_completion` | `async def stream_completion(provider: ModelProvider, model: LLMModel, messages: list[dict[str, str]]) -> AsyncIterator[str]` | 根据 `provider.type` 选择协议：`openai`/`aliyun`/`custom` 走 OpenAI 兼容；`anthropic` 走 Anthropic；其它类型回退 OpenAI 兼容；yield 文本增量；非 2xx 抛异常（不包含 `api_key`） |
| OpenAI 兼容请求 | `POST {endpoint.rstrip('/')}/chat/completions` | Header：`Authorization: Bearer <api_key>`、`Content-Type: application/json`；Body：`model=model.model_id`、`messages`、`stream=true`；解析上游 SSE `data: {...}` 的 `choices[0].delta.content`；遇到 `data: [DONE]` 结束 |
| Anthropic 请求 | `POST {endpoint.rstrip('/')}/v1/messages` | Header：`x-api-key: <api_key>`、`anthropic-version: 2023-06-01`、`Content-Type: application/json`；Body：`model=model.model_id`、`max_tokens=4096`、`messages`、`stream=true`；**消息整理规则**：连续同角色消息合并为一条（content 用 `\n\n` 连接），合并后若首条不是 `user` 则从最早消息开始丢弃直到首条为 `user`（保留最后一条 user 消息）；解析 `content_block_delta` 的 `delta.text` |
| 超时 | 连接超时 10s；读取超时 120s（或随实现配置；README/代码常量注明） | 超时抛出并转为 `event: error`（60002），不崩溃 |
| 资源释放 | 上游流使用 `async with client.stream(...)` 并在 `finally` 关闭 | 客户端断开/中止时停止读取并关闭上游连接 |

> 实现时 `llm_adapter` 不记录请求头中的 `api_key`；日志只记录模型 ID、供应商 ID/名称、耗时和错误摘要。

### 2.3 后端业务错误码

| 码 | 消息 | 触发场景 | 返回方式 |
|----|------|----------|----------|
| `401` | 未登录或 token 已过期 / 用户不存在 / 账号已被禁用 | `get_current_user` | 统一 JSON（认证模块） |
| `403` | 无权限执行此操作 | `require_permission("assistant:use")` | 统一 JSON（授权模块） |
| `60001` | 当前没有可用模型，请联系管理员配置模型 | 无默认可用模型/供应商配置不完整 | `POST /chat` 在 `prepare_chat` 阶段抛 `BizException` → 流开始前统一 JSON |
| `60002` | 模型调用失败，请稍后重试 | 上游非 2xx/网络错误/超时/连接失败 | 固定通过流中 SSE `event: error` 返回（`prepare_chat` 不发起上游请求；上游调用只发生在 `stream_chat` 开始后） |
| `60003` | 请求消息不合法 | 空 messages / 非法 role / 空 content / 超长 / 最后一条非 user / 条数超限 | `validate_chat_request` 在流开始前抛 `BizException` → 统一 JSON |
| `60004` | 上下文超出模型长度限制 | 最后一条用户消息超过上下文预算 | `prepare_chat` 在流开始前抛 `BizException` → 统一 JSON |

> 说明：统一 JSON 遵循 `ResponseSchema` 约定（HTTP 200 + `code`）。`validate_chat_request` 覆盖所有业务约束（返回 60003）；Pydantic 字段类型/缺失等格式解析失败仍由 FastAPI 返回 422（标准请求格式错误），前端对非统一响应/HTTP 非 2xx 显示通用“请求参数错误”。`GET /assistant/model` 不返回错误码 60001，而是业务码 200 + `available=false` + `reason`。

---

## 三、数据库设计（助手相关）

- **MVP 不新增表、不修改现有表结构**；不新增 Alembic migration。
- 只读依赖 `models` 与 `model_providers`：

```mermaid
erDiagram
    model_providers ||--o{ models : "provider_id (CASCADE)"
    model_providers {
        BIGINT id PK
        VARCHAR name
        VARCHAR type "openai/anthropic/aliyun/azure/local/custom"
        VARCHAR status
        VARCHAR endpoint
        TEXT api_key "仅后端使用，禁止返回前端"
        VARCHAR description
    }
    models {
        BIGINT id PK
        VARCHAR name
        VARCHAR model_id UK
        BIGINT provider_id FK
        INTEGER context_length "上下文预算依据"
        VARCHAR status "available 才可用"
        BOOLEAN is_default "助手取 is_default=true"
        TEXT description
    }
```

**默认模型查询语义（`AssistantService.get_default_model_context`）：**
- 条件：`models.is_default == True` 且 `models.status == "available"`；按 `models.id` 升序取第一条；
- 关联供应商需 `endpoint` 非空且 `api_key` 非空；任一缺失或无匹配模型 → `BizException(60001)`；
- 若未来 P1 增加会话持久化，届时再通过单独 PRD/迁移设计新增表（本期不做）。

---

## 四、UI 设计（智能助手页面）

详细页面线框、组件与状态规范见 [UI设计-plan.md](./UI设计-plan.md) 3.2 节；原型文件规划：`docs/ui/v10_assistant.html`（UI 设计阶段产出静态 HTML+CSS+JS 原型，本阶段不创建）。本节记录前端实现契约：

### 4.1 页面与路由

| 项目 | 内容 |
|------|------|
| 页面文件 | `app/src/pages/assistant/Chat.tsx`（默认导出 `Chat`）、`app/src/pages/assistant/index.ts`（`export { default as AssistantChat } from './Chat'`） |
| 路由 | `app/src/App.tsx` 受保护布局内新增：`<Route path="assistant" element={<PermissionRoute permission="assistant:use"><AssistantChat /></PermissionRoute>} />` |
| 菜单 | `DashboardLayout.tsx` 的 `menuItems` 新增：`{ path: '/assistant', icon: Sparkles/Bot, label: '智能助手', permission: 'assistant:use' }`，位于“工作台”之后、“Agent管理”之前 |
| 页面权限 | 无 `assistant:use` 菜单不渲染；直接访问 `/assistant` 被 `PermissionRoute` 重定向 `/403` |
| 标题/面包屑 | 面包屑 `首页 > 智能助手`；页面顶部标题“智能助手”+ 说明“基于平台默认模型的通用对话助手” |

### 4.2 组件状态与交互

| 状态/元素 | 行为 |
|-----------|------|
| `messages: ChatMessage[]` | 当前页面会话消息（仅内存；刷新/清空丢失）；每条含 `id`、`role`、`content`（助手生成中逐步追加）、可选 `error` 状态 |
| `input: string` | 输入框内容；字数计数 `input.length/8000`；空白 trim 后不可发送；输入达 8000 限制 maxLength |
| `streaming: boolean` | 生成中禁用发送、显示“停止生成”按钮；助手占位消息显示加载/光标；`AbortController` 保存当前请求；停止生成调用 `abort()` 并保留已生成内容，`streaming=false` |
| 发送流程 | 前端追加用户消息 → 追加助手空消息 → 调用 `assistantService.chatStream(messagesForApi, { onDelta, onDone, onError, signal })` → `onDelta` 追加文本并自动滚动到底部；`onDone` 结束 streaming；`onError` 在助手消息或提示区域显示错误与“重试”按钮 |
| 重试 | 重试时移除失败的助手消息/错误状态，以当前对话历史（含最后一条用户消息）重新发起流式请求 |
| 清空对话 | 若有进行中请求先 `abort()`；清空 `messages`、`input`、`error`、`streaming`，回到空状态 |
| 模型初始化 | 页面加载时调用 `assistantService.getModelInfo()`（`GET /api/v1/assistant/model`）：成功则记录 `modelInfo`，顶部显示模型名或“未配置模型”；`available=false` 时显示顶部提示条“当前没有可用模型，请联系管理员配置模型”，禁用输入与发送、保留清空按钮；加载中显示模型徽标骨架/占位，加载失败（非 401/403）显示提示并允许刷新 |
| 无可用模型 | `modelInfo?.available === false`，或对话请求返回 `code=60001` → 进入无可用模型禁用态；重试或刷新后可恢复 |
| 错误提示 | `60001` 显示无模型提示；`60002`/网络错误显示“模型调用失败，请稍后重试”+ 重试；`60003`/`60004`/422 显示后端消息或“请求参数错误”；**401 使用 `clearAuthAndRedirectToLogin()` 清理登录态并跳转 `/login`**（原生 fetch 不经过 ApiClient，需显式调用）；403 显示“无权限执行此操作”并保留页面 |
| Markdown 渲染 | 助手消息使用最小自研安全 Markdown 渲染（标题/列表/粗体/行内代码/代码块/链接/段落，先对所有文本做 HTML 转义再转换基础语法，不新增第三方依赖）；禁止原始 HTML 注入；长代码块 `overflow-x:auto`；链接 `target="_blank" rel="noopener noreferrer"` |
| 空状态 | 居中显示助手图标/头像 + 欢迎语“你好，我是辰光智能助手，有什么可以帮你？”+ 使用提示；不展示虚构历史会话 |
| 键盘与可访问性 | `Enter` 发送、`Shift+Enter` 换行；textarea 自动增高上限约 160px；发送/停止按钮有 `aria-label` 与 loading 状态；消息区 `role="log"`/`aria-live="polite"` 可选；颜色对比度遵循 UI 设计令牌 |

### 4.3 前端服务接口

| 名称 | 位置 | 定义/行为 |
|------|------|-----------|
| `ChatMessage` | `app/src/services/api/assistant.ts` 导出 | `{ role: 'user' \| 'assistant'; content: string }` |
| `AssistantModelInfo` | 同上 | `{ available: boolean; model_name: string \| null; model_id: string \| null; provider_type: string \| null; context_length: number \| null; reason: string \| null }` |
| `ChatStreamHandlers` | 同上 | `{ onDelta(text: string): void; onDone(finishReason?: string): void; onError(err: { code?: number; message: string }): void; signal?: AbortSignal }` |
| `apiAssistantService.getModelInfo` | `app/src/services/api/assistant.ts` | `() => Promise<AssistantModelInfo>`：调用 `apiClient.get('/assistant/model')`（复用 ApiClient 401/403 处理） |
| `apiAssistantService.chatStream` | `app/src/services/api/assistant.ts` | `(messages: ChatMessage[], handlers: ChatStreamHandlers) => Promise<void>`：使用 `fetch(API_BASE + '/assistant/chat', { method:'POST', headers:{'Content-Type':'application/json', Authorization: 'Bearer ' + token}, body: JSON.stringify({messages}), signal })`；非 2xx 或 `content-type` 为 JSON 时解析统一响应：`code === 401` 时调用 `client.ts:clearAuthAndRedirectToLogin()` 再 `onError({code:401, message})`；其他业务码（403/60001~60004 等）调用 `onError({code, message})` 且不清登录态；`text/event-stream` 时使用 `res.body.getReader()` + `TextDecoder` 解析 SSE 帧（兼容 `\r\n`，按 `\n\n` 分帧，解析 `event:`/`data:`），对应事件调用 `onDelta`/`onDone`/`onError`；流结束且未收到 `done` 时调用 `onDone()`；网络异常且非 abort 时调用 `onError({message:'模型调用失败，请稍后重试'})`；`AbortError` 静默结束（由页面状态处理停止生成） |
| `mockAssistantService.chatStream` | `app/src/services/mock/assistant.ts` | 按固定间隔（如 50ms）分片回调一段中文示例回复的 `onDelta`，最后 `onDone('stop')`；支持 `signal` 中止；用于 mock 模式演示 |
| `mockAssistantService.getModelInfo` | `app/src/services/mock/assistant.ts` | 返回 `{ available: true, model_name: 'Mock 默认模型', model_id: 'mock-default', provider_type: 'openai', context_length: 4096, reason: null }` |
| `assistantService` | `app/src/services/assistant.ts` | 沿用现有模式：`export const assistantService = USE_MOCK ? mockAssistantService : apiAssistantService`，同时暴露 `chatStream` 与 `getModelInfo` |

---

## 五、文件结构（后续实施阶段变更清单）

| 操作 | 文件 | 内容 |
|------|------|------|
| Create | `src/modules/assistant/__init__.py` | 包初始化 |
| Create | `src/modules/assistant/schema.py` | `ChatMessage`、`AssistantChatRequest`、`AssistantModelInfo` 及 `validate_chat_request` |
| Create | `src/modules/assistant/llm_adapter.py` | `stream_completion`，OpenAI 兼容 / Anthropic 流式解析，消息整理，错误与超时映射 |
| Create | `src/modules/assistant/service.py` | `AssistantService`：默认模型查询、`get_model_info`、消息准备/截断、`prepare_chat`、SSE 流编排 |
| Create | `src/modules/assistant/api.py` | `APIRouter(prefix="/assistant")`，`POST /chat` SSE 与 `GET /model` 端点及权限依赖 |
| Modify | `src/main.py` | 导入并注册 `assistant_router`（`prefix="/api/v1"`） |
| Create | `test/test_assistant_schema.py` | Schema 校验测试（60003/60004 边界、长度/最后一条校验） |
| Create | `test/test_assistant_service.py` | 默认模型查询（60001）、上下文截断、SSE 事件格式、上游错误映射（60002）测试（mock `llm_adapter`/httpx） |
| Create | `app/src/services/api/assistant.ts` | 类型与服务：`chatStream`、SSE 解析、401/403 处理 |
| Create | `app/src/services/mock/assistant.ts` | mock 流式实现 |
| Create | `app/src/services/assistant.ts` | Mock/API 切换导出 |
| Create | `app/src/pages/assistant/Chat.tsx`、`index.ts` | 聊天页面与导出 |
| Modify | `app/src/App.tsx` | 新增 `/assistant` 路由（`PermissionRoute permission="assistant:use"`） |
| Modify | `app/src/layouts/DashboardLayout.tsx` | 菜单新增“智能助手”项（`assistant:use`） |
| Create | `docs/ui/v10_assistant.html` | 静态原型（UI 设计阶段产出，非本实施阶段代码） |

---

## 六、任务分解（后续实现阶段执行）

> 说明：以下任务为**后续迭代**实施计划；当前阶段只做需求/设计评审，不执行代码任务。每个任务完成后由用户指定 commit 消息并按项目级 `rongchuang-review-commit-push` 流程提交推送。

### Task 1: 后端请求 Schema 与校验

**Files:**
- Create: `src/modules/assistant/__init__.py`
- Create: `src/modules/assistant/schema.py`
- Test: `test/test_assistant_schema.py`

**Interfaces:**
- Consumes: `src/core/exceptions.py:BizException`
- Produces: `ChatMessage`、`AssistantChatRequest`（字段与约束见 2.2.2 节）

- [ ] **Step 1: 编写 Schema 校验测试**

`test/test_assistant_schema.py` 覆盖：
- `test_valid_request_accepted`：`validate_chat_request` 对 `messages=[{"role":"user","content":"你好"}]` 不抛异常；
- `test_empty_messages_rejected`：`messages=[]` → 抛 `BizException(code=60003)`；
- `test_invalid_role_rejected`：`role="system"` 或 `"tool"` → 抛 `BizException(code=60003)`；
- `test_empty_content_rejected`：`content=""` / `"   "` → 抛 `BizException(code=60003)`；
- `test_content_too_long_rejected`：`content` 长度 8001 → 抛 `BizException(code=60003)`；长度 8000 通过；
- `test_last_message_must_be_user`：最后一条为 `assistant` → 抛 `BizException(code=60003)`；
- `test_messages_over_limit_rejected`：51 条消息 → 抛 `BizException(code=60003)`；50 条且最后一条 user 通过。

- [ ] **Step 2: 运行测试确认失败**

Run: `pytest test/test_assistant_schema.py -v`
Expected: FAIL（模块/Schema 未定义）。

- [ ] **Step 3: 实现 Schema 与校验**

按 2.2.2 节定义字段与约束；校验逻辑抛出 `BizException(code=60003, message="请求消息不合法")`。

- [ ] **Step 4: 运行测试确认通过**

Run: `pytest test/test_assistant_schema.py -v`
Expected: 全部 PASS。

### Task 2: 默认模型查询、上下文准备与流式编排

**Files:**
- Create: `src/modules/assistant/service.py`
- Create: `src/modules/assistant/llm_adapter.py`（本任务先定义接口与 stub/mock 行为，Task 3 完成真实适配）
- Test: `test/test_assistant_service.py`

**Interfaces:**
- Consumes: `src/modules/model/model.py:LLMModel`、`src/modules/provider/model.py:ModelProvider`、`src/modules/assistant/schema.py:ChatMessage`、`src/core/exceptions.py:BizException`；`llm_adapter.stream_completion(provider, model, messages) -> AsyncIterator[str]`
- Produces: `AssistantService(db)` 的 `get_default_model_context()`、`prepare_messages(messages, context_length)`、`prepare_chat(messages) -> PreparedChat`、`stream_chat(prepared) -> AsyncIterator[str]`（SSE 帧格式见 2.2.2 节）

- [ ] **Step 1: 编写服务层测试**

`test/test_assistant_service.py`（使用临时 SQLite 异步会话 + 依赖覆盖/工厂，mock `llm_adapter.stream_completion`）：
- `test_get_default_model_context_requires_available_default`：无模型、模型 `is_default=False`、模型 `status!="available"`、供应商缺 `endpoint`/`api_key` 均抛 `BizException(code=60001)`；有合格默认模型时返回模型与供应商；
- `test_get_default_model_context_multiple_defaults_picks_smallest_id`：两条 `is_default=true` 且可用时取 `id` 较小者；
- `test_prepare_messages_truncates_from_oldest`：构造多轮消息使总估算超 `context_length*0.8`，断言返回消息保留了最后的 user 消息、丢弃最早的消息对；`test_prepare_messages_rejects_oversize_last_message` 最后一条超预算抛 `BizException(code=60004)`；
- `test_prepare_chat_raises_before_stream`：无可用默认模型时 `await prepare_chat(messages)` 立即抛 `BizException(code=60001)`（不进入流式生成）；
- `test_get_model_info_available_and_unavailable`：有合格默认模型时 `get_model_info()` 返回 `available=True`、正确的 `model_name/model_id/provider_type/context_length` 且不包含 `api_key`；无可用模型时返回 `available=False`、`reason="当前没有可用模型，请联系管理员配置模型"`，不抛异常；
- `test_stream_chat_emits_delta_and_done`：以 `PreparedChat` 调用 `stream_chat`，mock adapter 依次产出 `"你"`、`"好"`，断言生成的 SSE 帧依次为 `event: delta`（内容 `你`）、`event: delta`（内容 `好`）、`event: done`，帧以 `\n\n` 结尾；
- `test_stream_chat_maps_adapter_error_to_error_event`：mock adapter 抛 `httpx.HTTPError("upstream failed")`，断言产出 `event: error` 且 `data` 包含 `"code": 60002`，随后流结束，不向上抛未捕获异常；
- `test_stream_chat_response_does_not_include_api_key`：完整流输出断言不包含供应商 `api_key` 字符串。

- [ ] **Step 2: 运行测试确认失败**

Run: `pytest test/test_assistant_service.py -v`
Expected: FAIL（`AssistantService` 未定义）。

- [ ] **Step 3: 实现服务层**

实现默认模型查询（2.2.3 / 3 节规则）、`get_model_info`、消息准备/截断、`prepare_chat`（聚合 `PreparedChat`，在流开始前完成 60001/60004 校验）、SSE 帧封装（`event: delta\ndata: {"content": "..."}\n\n`、`event: done\ndata: {"finish_reason": "stop"}\n\n`、`event: error\ndata: {"code": 60002, "message": "模型调用失败，请稍后重试"}\n\n`）；`stream_chat` 接收 `PreparedChat`，将上游异常转换为 error 事件；日志不记录 `api_key`。

- [ ] **Step 4: 运行测试确认通过**

Run: `pytest test/test_assistant_service.py -v`
Expected: 全部 PASS。

### Task 3: LLM 适配层（OpenAI 兼容 / Anthropic 流式）与模型注册

**Files:**
- Modify: `src/modules/assistant/llm_adapter.py`
- Create: `src/modules/assistant/api.py`
- Modify: `src/main.py`
- Test: `test/test_assistant_service.py`（补充适配层测试，使用 mock httpx transport/响应流）

**Interfaces:**
- Consumes: `ModelProvider`（`type`、`endpoint`、`api_key`）、`LLMModel`（`model_id`、`context_length`）、`httpx.AsyncClient`
- Produces: `stream_completion(provider, model, messages)` 真实实现；`POST /api/v1/assistant/chat` 路由注册

- [ ] **Step 1: 补充适配层测试**

用 `httpx.MockTransport` 或 monkeypatch 模拟上游 SSE 响应：
- `test_openai_compatible_stream_parses_deltas`：`provider.type="openai"`（以及 `aliyun`/`custom` 回退）时，断言请求 URL 为 `{endpoint}/chat/completions`、请求头 Bearer 使用 `api_key`、body 含 `stream: true` 与 `model_id`；增量解析正确、`[DONE]` 结束；
- `test_anthropic_stream_parses_text_deltas`：`provider.type="anthropic"` 时请求 `/v1/messages`、头部 `x-api-key`/`anthropic-version`，解析 `content_block_delta` 的 `delta.text`；
- `test_upstream_non_2xx_raises_for_service_mapping`：上游 429/500 抛出异常且错误消息不包含 `api_key`。

- [ ] **Step 2: 实现适配器与 API 路由**

- `llm_adapter.py` 按 2.2.3 节实现两种协议（`httpx.AsyncClient` 流式，超时与关闭策略）；
- `api.py`：定义 `POST /chat` 与 `GET /model`，权限 `require_permission("assistant:use")`；
  - `GET /model`：`return ResponseSchema(data=await AssistantService(db).get_model_info())`（业务码 200，不暴露密钥）；
  - `POST /chat`：端点顺序为 `validate_chat_request(request)`（60003）→ `prepared = await AssistantService(db).prepare_chat(request.messages)`（60001/60004）→ 返回 `StreamingResponse(AssistantService(db).stream_chat(prepared), media_type="text/event-stream", headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"})`；流开始前的 `BizException`（60001/60003/60004）由全局异常处理器转统一 JSON；
- `main.py` 导入 `assistant_router` 并 `app.include_router(assistant_router, prefix="/api/v1")`。

- [ ] **Step 3: 运行后端测试与接口抽查**

Run: `pytest test/test_assistant_schema.py test/test_assistant_service.py -v`
Expected: 全部 PASS。手工启动后端后用 `viewer/123456` token 调用 `POST /api/v1/assistant/chat` 验证权限与 SSE（无真实模型配置时应返回 60001 统一 JSON，而非 500）。

- [ ] **Step 4: 提交（后续实施阶段执行）**

由用户指定信息后提交相关文件。

### Task 4: 前端服务层（SSE 解析 / abort）与 Mock

**Files:**
- Create: `app/src/services/api/assistant.ts`
- Create: `app/src/services/mock/assistant.ts`
- Create: `app/src/services/assistant.ts`

**Interfaces:**
- Consumes: `API_BASE`（`app/src/services/config.ts`）、`tokenStorage`/`apiClient`/`clearAuthAndRedirectToLogin`（`app/src/services/api/client.ts`）、`USE_MOCK`
- Produces: `ChatMessage`、`AssistantModelInfo`、`ChatStreamHandlers`；`assistantService.chatStream(messages, handlers): Promise<void>`、`assistantService.getModelInfo(): Promise<AssistantModelInfo>`（真实与 mock 实现签名一致）

- [ ] **Step 1: 实现 API 服务**

按 4.3 节实现：
- `apiAssistantService.getModelInfo()` 调用 `apiClient.get('/assistant/model')`（复用 ApiClient 401/403 处理）；
- `apiAssistantService.chatStream`：SSE 分帧解析（兼容 `\r\n` 换行）、事件分发（`delta`/`done`/`error`）、JSON 响应业务错误分流——`code === 401` 必须先调用 `clearAuthAndRedirectToLogin()`（清 `tokenStorage` 与 `localStorage.user`，非 `/login` 页跳转 `/login`），再 `onError({code:401, message})`；其他 `code=403/60001/60002/60003/60004` 调用 `onError` 且不清登录态；`signal` 透传 `fetch`；`AbortError` 静默结束；不将 token/api_key 写入 console。

- [ ] **Step 2: 实现 mock 服务与切换入口**

`mockAssistantService.chatStream` 与 `mockAssistantService.getModelInfo` 按 4.3 节实现；`services/assistant.ts` 按 `USE_MOCK` 导出 `assistantService`（同时暴露 `chatStream` 与 `getModelInfo`）。

- [ ] **Step 3: 静态检查**

将新文件纳入 TypeScript/ESLint 检查；运行 `cd app && npm.cmd run lint` 确认新增文件无 lint 错误（历史 mock 文件既有错误不计入）。

### Task 5: 前端智能助手页面、路由与菜单

**Files:**
- Create: `app/src/pages/assistant/Chat.tsx`
- Create: `app/src/pages/assistant/index.ts`
- Modify: `app/src/App.tsx`
- Modify: `app/src/layouts/DashboardLayout.tsx`

**Interfaces:**
- Consumes: `usePermission()`、`PermissionRoute`、`assistantService.chatStream`、`ChatMessage`、`ApiError`、UI 设计令牌与布局
- Produces: `/assistant` 页面（受 `assistant:use` 保护）与菜单入口

- [ ] **Step 1: 实现 Chat 页面**

按 UI 设计计划 3.2 节与本文档 4.2 节实现页面结构、状态与交互（消息列表、最小自研安全 Markdown 渲染且不新增第三方依赖、输入区字数计数与 Enter/Shift+Enter、发送/停止、清空对话、重试、自动滚动）；页面挂载时调用 `assistantService.getModelInfo()` 设置 `modelInfo`（顶部模型徽标/无模型禁用态/加载失败提示）；401 场景由 `chatStream` 调用 `clearAuthAndRedirectToLogin()` 跳转登录；组件拆分参考 `MessageList`、`MessageBubble`、`ChatInput`、`EmptyState` 等（可为同文件内子组件或独立组件文件，保持单一职责）。

- [ ] **Step 2: 接入路由与菜单**

- `App.tsx` 在受保护布局内新增 `assistant` 路由，使用 `<PermissionRoute permission="assistant:use">` 包裹 `<AssistantChat />`；
- `DashboardLayout.tsx` 的 `menuItems` 增加智能助手入口（`permission: 'assistant:use'`，图标使用现有 lucide 图标如 `Sparkles` 或 `Bot`），位置在工作台之后、Agent管理之前；无权限用户自动被菜单过滤隐藏。

- [ ] **Step 3: 手工验收交互与权限**

- `admin/123456`、`operator/123456`、`viewer/123456` 均可见“智能助手”菜单并进入 `/assistant`；在 mock 模式下发送消息可见分片流式回复、停止生成、清空对话、Enter/Shift+Enter 与字数计数；
- 使用内置角色移除 `assistant:use` 权限（或使用无该权限的测试用户）登录：菜单不显示；直接访问 `/assistant` 重定向 `/403`；
- 未登录访问 `/assistant` → `/login`；
- 后端无可用默认模型时（关闭默认模型）页面初始化 `GET /assistant/model` 返回 `available=false`，显示无模型提示、顶部显示“未配置模型”、输入禁用且无请求循环；恢复默认模型后重新加载可恢复；
- token 过期时在智能助手页面发送消息：`chatStream` 的 JSON 401 分支调用 `clearAuthAndRedirectToLogin()`，清除本地登录态并跳转 `/login`；
- 后端模拟 500/超时/网络断开时页面显示“模型调用失败，请稍后重试”与重试按钮，不崩溃；
- 助手返回 Markdown（标题、列表、粗体、代码块）正确渲染且不执行脚本/原始 HTML；
- 浏览器 DevTools Network/Console/Application 中不出现任何供应商 `api_key`；
- `npm.cmd run lint` 通过（新增文件无错误）。

### Task 6: 智能助手全量验收（后续实施阶段）

**Files:**
- Test: `test/test_assistant_schema.py`、`test/test_assistant_service.py`
- Read: `docs/prd/PROJECT_SPEC_V2.md` 第四章、本文档

**Interfaces:**
- Consumes: Task 1~5 的产出
- Produces: 智能助手验收记录

- [ ] **Step 1: 运行后端全部相关测试**

Run: `pytest test/test_assistant_schema.py test/test_assistant_service.py test/test_permission_dependency.py test/test_rbac_endpoint_matrix.py -v`
Expected: 全部 PASS（接口矩阵测试需同步纳入 `/api/v1/assistant/chat` 与 `/api/v1/assistant/model` → `assistant:use` 期望项）。

- [ ] **Step 2: 对照 PRD 4.3 验收标准逐项验证**

1. 有 `assistant:use` 权限用户从侧边栏进入 `/assistant`，使用默认模型多轮对话，回复流式展示且上下文连续；
2. 无权限用户看不到菜单、直接访问 `/assistant` 跳转 `/403`、调用 `/api/v1/assistant/chat` 返回 403；
3. 未登录访问返回 401；无可用模型时提示且不发起模型请求；
4. 浏览器网络/本地存储不出现供应商 `api_key`；
5. 模型调用失败/超时有可读错误提示，页面不崩溃。

- [ ] **Step 3: 回归与记录**

`pytest` 现有用例通过；前端 `npm.cmd run lint` 通过；按项目级 `rongchuang-review-commit-push` 流程提交推送。

---

## 七、验收标准汇总

1. **权限**：`assistant:use` 控制菜单、路由（`/assistant`）与全部 `/api/v1/assistant/*` 接口（含 `GET /assistant/model`、`POST /assistant/chat`）；未登录业务码 401、无权限 403 行为与全局约定一致；原生 fetch 的 401 分支调用 `clearAuthAndRedirectToLogin()` 统一跳转登录。
2. **MVP 功能**：页面初始化通过 `GET /assistant/model` 获取模型可用性与名称；默认模型查询与 60001 降级；请求校验 60003 与上下文截断 60004；SSE `delta`/`done`/`error`（60002 固定经 SSE error 返回）事件格式；多轮上下文；停止生成/清空对话；最小自研安全 Markdown 渲染（不新增第三方依赖）；错误提示与重试。
3. **安全**：供应商 `api_key` 不出现在响应、SSE、前端存储或日志；不渲染助手输出的原始 HTML/脚本。
4. **数据库**：不新增/修改表结构，仅只读 `models`/`model_providers`。
5. **回归**：新增后端测试通过；前端 lint 通过；既有 RBAC/认证/业务功能不受影响。
6. **范围边界**：P1 功能（切换模型、知识库、会话历史持久化、Agent/工具调用、文件上传、多模态）不进入 MVP 实现。
