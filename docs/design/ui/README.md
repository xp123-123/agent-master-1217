# 辰光 Agent · UI 原型说明（Light Blueprint）

本目录包含基于 [docs/prd/PROJECT_SPEC_V3.md](../../prd/PROJECT_SPEC_V3.md)、[docs/design/plans/UI设计-plan.md](../plans/UI设计-plan.md) 及既有设计文档构建的**全量高保真 UI 原型**。

> **视觉基线说明**：本次原型采用「商用科技 · 淡蓝」主题（Light Blueprint），以冷色蓝、浅蓝、青蓝、蓝灰为主，**不使用红色、粉红色或其他高饱和暖色**。本文档与 `index.html` 为当前原型的权威说明；`ChenguangAgentDesign.md` 与 `docs/design/plans/UI设计-plan.md` 中旧的暖金/余烬红配色、`--danger:#EF4444` 等历史令牌仅作历史参考，不再作为本套原型的视觉依据；静态原型路径以本目录 `*.html` 为准（替代历史 `docs/ui/v*_<module>.html` 规划）。

## 1. 交付物结构

```
docs/design/ui/
├── index.html                  # 原型总览（41 页地图、设计令牌、路由与截图索引）
├── login.html ...              # 41 个静态页面（见 §3）
├── assets/
│   ├── css/app.css             # 全部样式（独立 CSS 文件，HTML 中无 <style>/内联 style）
│   └── js/
│       ├── mock-data.js        # 模拟数据：角色/权限、演示账号、助手回复、通知
│       └── app.js              # 交互：角色切换/权限守卫/搜索/Tab/Modal/Toast/登录/助手
├── screenshots/                # 41 张高清 PNG（宽 2400px，整页截图）
└── README.md                   # 本说明
```

- 纯 **HTML + CSS + JavaScript**，无框架、无构建步骤、无外部 CDN/字体依赖；可直接双击任意 `.html` 以 `file://` 打开。
- CSS 与 JS 全部外置为独立文件，HTML 内不包含 `<style>`、内联 `style=` 或内联脚本。
- 页面所有可跳转元素均为真实相对链接，无 `#` 占位；全部内部链接目标存在。
- 截图与 HTML 同名对应：`<page>.html` ↔ `screenshots/<page>.png`。

## 2. 设计系统（Light Blueprint）

### 2.1 色彩令牌

| 令牌 | 色值 | 用途 |
|------|------|------|
| `--ink` | `#0B1F3A` | 深海墨蓝：主标题、侧栏底色 |
| `--ink-2` | `#173A63` | 次级标题、正文强调 |
| `--primary` | `#2F80ED` | 主操作蓝：按钮、激活态、图表主色 |
| `--primary-600` | `#1F66D1` | 主操作深蓝（hover / 文本链接） |
| `--primary-50` | `#EAF4FF` | 浅蓝强调背景（标签、信息条） |
| `--sky` | `#56B6F7` | 天空浅蓝：图表辅助线、渐变 |
| `--cyan` | `#0EA5E9` | 青蓝：数据强调 |
| `--teal` | `#0E8F83` | 成功/在线状态青 |
| `--bg` | `#F2F7FD` | 冰蓝页面背景 |
| `--surface` | `#FFFFFF` | 卡片/面板/弹窗表面 |
| `--line` | `#D5E4F5` | 边框/分割线 |
| `--muted` | `#4F6B8A` | 次要文字 |
| `--soft` | `#6B84A4` | 辅助提示文字 |
| `--sidebar` | `#0A1F3B` | 侧栏深海蓝 |

状态色仅使用蓝/浅蓝/青/蓝灰体系：成功 teal、信息 primary、草稿/提醒使用蓝灰（`--gold` 命名保留但实际色值为 `#3E6597` 冷蓝灰）；全站无红/粉/橙/黄配色。

### 2.2 字体与排版

- 正文：`"Segoe UI Variable", "Segoe UI", "Microsoft YaHei UI", "Microsoft YaHei", sans-serif`
- 展示/标题/数字：`"Bahnschrift", "Aptos Display", "Segoe UI Variable", ...`（几何科技感，用于大数字、页面标题）
- 等宽：`"Cascadia Code", "Consolas", monospace`（权限编码、ID、时间戳、代码块）
- 基础字号 14px；页面标题 26px（Bahnschrift 700）；面板标题 15px；表格 12.5–13px；小标签 ≥ 11px。

### 2.3 布局与组件

- **布局**：左侧固定侧栏 256px（深海军蓝渐变 + 蓝图网格纹理）；右侧工作区包含 62px 吸顶顶栏 + 最大宽度 1500px 内容区 + 页脚。仅 PC 端（≥ 1280px），窄屏降级为可滚动布局，无移动端专门设计。
- **背景**：`#F2F7FD` 冰蓝底叠加 32px 淡蓝图网格与浅蓝径向光晕（`.ambient-grid`），呼应“科技蓝图”主题。
- **卡片/面板**：白色表面、1px `--line` 边框、14px 圆角、轻阴影；标题栏统一 15px 粗体 + 12px 副标题。
- **统计卡**：4 列网格；大数字使用 Bahnschrift；右上角图标；底部含趋势 delta 与迷你 sparkline。
- **表格**：表头 `--surface-2` 底色、12px 次要色文字；行悬停浅蓝；支持搜索框过滤、空结果行、复选框、分页（`Pagination` 风格）。
- **标签/状态**：圆角胶囊 + 状态圆点；蓝/青/灰蓝三种语义。
- **表单**：`form-grid` 2/3 列；label 12px 加粗、必填星号、hint 辅助文案；输入框 36px 高、focus 蓝色外发光；`field()` 自动补充 `aria-label`。
- **按钮**：主操作蓝渐变、第二操作白底描边、幽灵操作透明；危险操作采用冷蓝灰描边（不使用红色）。
- **图表（纯 SVG/CSS，无图表库）**：
  - 面积/折线图：主折线 `chart-line` + 浅蓝填充 `chart-area` + 辅助线 `chart-line--soft`；
  - 柱状图、水平排行条（`bar-track` / `bar-fill` + `w-*` 宽度类）；
  - 环形图（`donut`，纯 SVG `stroke-dasharray`）；
  - 所有图表色系均为蓝/浅蓝/青色，无红色。
- **智能助手**：聊天面板 + 右侧信息栏；用户气泡为蓝色渐变、助手气泡为白色卡片；代码块深蓝面板；支持流式输出、停止生成、清空对话、无可用模型禁用态、调用失败重试态。
- **弹窗/Toast**：居中弹窗（遮罩 `rgba(8,26,50,.42)` + blur）、支持 `Escape`/点击遮罩关闭；右上角 Toast 2.6s 自动消失。
- **可访问性**：`--muted/#4F6B8A`、`--soft/#6B84A4` 已达到正文可读对比度；主按钮使用 `#2570DA→#1B5FC4` 渐变保证白字对比度；`prefers-reduced-motion` 下禁用动效；图标按钮带 `title`/`aria-label`；表单通过 `field()` 补充 `aria-label`。

## 3. 页面清单与路由映射（41 页）

| 分组 | 文件 | 对应路由 | 说明 |
|------|------|----------|------|
| 总览 | `index.html` | — | 原型总览：设计令牌、页面地图、截图索引、演示说明 |
| 入口 | `login.html` | `/login` | 验证码登录；演示账号一键填充并自动切换对应角色视图 |
| 入口 | `dashboard.html` | `/` | 工作台：调用统计、趋势/占比图、活跃 Agent、健康度、动态 |
| 入口 | `assistant.html` | `/assistant` | 智能助手：多轮对话、流式输出、停止/清空、状态演示（无模型/调用失败） |
| 入口 | `forbidden.html` | `/403` | 403 无权限页：返回首页/返回上一页；不展示权限编码给普通用户 |
| Agent | `agents.html` | `/agents` | Agent 列表：搜索、类型筛选、状态/指标、分页 |
| Agent | `agent-create.html` | `/agents/create`（编辑复用） | Agent 配置：基本/模型/提示词/知识工具 + 模板与预览 |
| Agent | `agent-detail.html` | `/agents/:id` | 详情：指标、配置概览 Tab（模型/检索/工具）、最近对话、活动 |
| Agent | `agent-test.html` | `/agents/:id/test` | 对话式测试、调用诊断、测试记录 |
| Agent | `agent-versions.html` | `/agents/:id/versions` | 版本历史、发布/回滚、检查清单 |
| Agent | `agent-monitor.html` | `/agents/:id/monitor` | 调用趋势、错误分布、延迟分布、异常事件 |
| 模型 | `models.html` | `/models` | 模型列表、能力标签、价格、默认标识 |
| 模型 | `providers.html` | `/models/providers` | 供应商卡片、连接状态、添加/编辑弹窗、测试连接 |
| 模型 | `model-create.html` | `/models/create`（编辑复用） | 模型配置：基础信息、能力、定价、供应商凭证 |
| 模型 | `model-test.html` | `/models/:id/test` | 模型提示测试、返回结果与 Token 统计 |
| Prompt | `prompts.html` | `/prompts` | Prompt 列表、分类标签、状态与使用量 |
| Prompt | `prompt-create.html` | `/prompts/create`（编辑复用） | Prompt 编辑、变量定义、运行预览 |
| Prompt | `prompt-versions.html` | `/prompts/:id/versions` | 版本历史、内容预览、版本对比、使用情况 |
| 知识库 | `knowledge.html` | `/knowledge` | 知识库列表：状态、Embedding、文档/分段/存储 |
| 知识库 | `knowledge-create.html` | `/knowledge/create` | 创建知识库：Embedding、分段策略、检索策略 |
| 知识库 | `knowledge-detail.html` | `/knowledge/:id` | 知识库详情 Tab（概览/文档管理/配置）、最近文档 |
| 知识库 | `knowledge-documents.html` | `/knowledge/:id/documents` | 文档上传弹窗、处理状态、重试、删除 |
| 知识库 | `knowledge-segments.html` | `/knowledge/:id/segments` | 分段列表、文档过滤、编辑/删除、重建索引 |
| 知识库 | `knowledge-test.html` | `/knowledge/:id/test` | 检索测试：查询参数、召回结果与相似度、调优建议 |
| 工具 | `tools.html` | `/tools` | 工具列表、类型、启用状态、调用统计 |
| 工具 | `tool-create.html` | `/tools/create`（编辑复用） | 工具注册：HTTP API 配置、Function Calling 定义 |
| 工具 | `tool-detail.html` | `/tools/:id` | 工具配置、在线测试、最近调用日志、被引用 Agent |
| 对话 | `conversations.html` | `/conversations` | 对话日志列表：Agent/用户/轮次/Token/费用/满意度 |
| 对话 | `conversation-detail.html` | `/conversations/:id` | 对话内容、链路追踪 TurnTrace、会话信息、反馈标注 |
| 分析 | `analytics-usage.html` | `/analytics` | 用量统计：趋势、模型分布、Agent 排行、用户活跃度 |
| 分析 | `analytics-costs.html` | `/analytics/costs` | 费用分析：每日费用、费用构成、预算与模型明细 |
| 分析 | `analytics-evaluation.html` | `/analytics/evaluation` | 效果评估：满意度/准确率趋势、维度评分、低分抽样 |
| 系统 | `users.html` | `/system/users` | 用户管理：角色分配弹窗（按用户回填）、状态、删除 |
| 系统 | `roles.html` | `/system/roles` | 角色管理：内置保护、分配权限弹窗（15 模块分组/组级全选/角色回填） |
| 系统 | `permissions.html` | `/system/permissions` | 权限目录：51 条（50 内置 + 1 自定义）、模块筛选、内置保护 |
| 系统 | `api-keys.html` | `/system/api-keys` | API 密钥：脱敏展示、授权范围、限流、创建弹窗 |
| 系统 | `audit.html` | `/system/audit` | 审计日志：操作人/动作/模块/目标/IP/结果 |
| 系统 | `alerts.html` | `/system/alerts` | 告警规则：指标条件、持续时间、级别、渠道、状态 |
| 系统 | `system-settings.html` | `/system/settings` | 系统配置：基础信息、默认模型、安全策略、邮件通知 Tab |
| 个人 | `profile.html` | `/profile` | 个人资料：身份随角色切换同步、基本信息、权限、最近活动 |
| 个人 | `account-settings.html` | `/settings` | 账户设置：界面偏好、通知偏好、账户安全 |

## 4. 模拟数据与 RBAC 演示

### 4.1 演示账号

| 账号 | 密码 | 角色 | 权限范围 |
|------|------|------|----------|
| `admin` | `123456` | 管理员 | 全部权限（50 项内置，超管直通） |
| `operator` | `123456` | 运营人员 | 业务模块完整操作权限（25 项），无系统管理权限 |
| `viewer` | `123456` | 只读访客 | 业务模块只读权限（8 项），无写操作与系统管理权限 |

- 登录页点击演示账号按钮可一键填充；提交后按账号自动写入角色视图（`localStorage["chenguang.proto.role"]`），进入工作台后侧栏/菜单/按钮按角色显隐。
- 侧栏底部「角色视图」下拉可随时切换 `管理员 / 运营人员 / 只读访客` 预览权限效果；退出登录会清除角色状态。
- 点击「运营人员」或「只读访客」登录后，或无权限角色直接打开系统管理页面 URL（如 `users.html`），会触发前端路由守卫并跳转「403 无权限」页面；`forbidden.html` 提供“返回首页 / 返回上一页”。
- 个人资料页（`profile.html`）的姓名、头像、角色与权限范围会随当前角色同步更新。

### 4.2 交互演示要点

- **表格搜索**：带搜索框的页面支持实时过滤；无匹配时显示空结果行。
- **Tabs**：Agent 详情配置、知识库详情、系统配置支持 Tab 切换。
- **弹窗**：用户“分配角色”按当前行用户回填已选角色并更新标题；角色“分配权限”按当前角色回填权限（admin 50 / operator 25 / viewer 8 / content_ops 12 / auditor 6），弹窗包含 15 个模块分组、中文名称+编码、组级全选/取消与半选状态。
- **权限管理**：模块筛选 chips 可切换过滤表格；分页/统计与权限总数 51 一致。
- **智能助手**：输入消息可触发模拟流式回复（支持基础 Markdown：粗体、行内代码、代码块、列表）；点击「停止生成」中止并保留已生成内容；「清空对话」恢复欢迎空状态；右侧「状态演示」可切换“正常对话 / 无可用模型（输入禁用+提示）/ 调用失败（可重试）”。
- **Agent 测试页**：复用聊天交互，可发送测试消息、清空会话。
- **数据统计**：用量/费用/效果评估三页顶部提供统一二级导航，任意页面可互相进入。
- **其他**：登录表单提交跳转工作台；表单提交展示 Toast 后返回列表；弹窗支持 Escape/遮罩关闭；供应商测试连接按连接状态给出不同反馈。

## 5. 截图说明

- `screenshots/<name>.png` 与每个 HTML 一一对应，共 41 张。
- 截图规格：宽 2400px（1600 CSS px × 1.5 DPR），高度按页面整页内容自适应（1350px ~ 3609px），使用无头 Chrome 在 `file://` 下加载后整页捕获。
- 默认截图为 `admin`（管理员）视图；如需生成 operator / viewer 视图截图，可在打开页面时附加 `?role=operator` 或 `?role=viewer`（自动切换角色视图；无权限页面会跳转 403）。

## 6. 与旧文档的关系

- `PROJECT_SPEC_V3.md` 的 RBAC 权限目录、角色与页面矩阵是本原型功能覆盖的依据；页面视觉与令牌以本 README 及 `index.html` 为准。
- `ChenguangAgentDesign.md` 保留为早期设计原则参考（其暖金/余烬红与移动端建议不适用于本套淡蓝 PC 原型）。
- `docs/design/plans/UI设计-plan.md` 中原有的 `docs/ui/v1~v9` 路径与旧灰蓝原型令牌为 V2 计划产物；本目录为 V3 全量高保真原型实现，覆盖其页面规划并替代其视觉体系。
