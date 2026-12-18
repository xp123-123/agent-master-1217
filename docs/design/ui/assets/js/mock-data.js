/* 辰光 Agent · 原型模拟数据（UI Prototype Mock Data） */
window.CHENGUANG_MOCK = {
  version: "v3.0",
  productName: "辰光 Agent",
  productTagline: "Enterprise Agent Console",

  roles: {
    admin: {
      label: "管理员",
      username: "admin",
      userName: "系统管理员",
      email: "admin@chenguang.ai",
      avatar: "管",
      permSummary: "50 项内置权限",
      permissions: ["*"]
    },
    operator: {
      label: "运营人员",
      username: "operator",
      userName: "周航",
      email: "operator@chenguang.ai",
      avatar: "周",
      permSummary: "25 项业务权限",
      permissions: [
        "assistant:use",
        "agent:read", "agent:create", "agent:update", "agent:delete", "agent:publish",
        "model:read", "model:create", "model:update", "model:delete",
        "prompt:read", "prompt:create", "prompt:update", "prompt:delete", "prompt:publish",
        "knowledge:read", "knowledge:create", "knowledge:update", "knowledge:delete",
        "tool:read", "tool:create", "tool:update", "tool:delete",
        "conversation:read", "analytics:read"
      ]
    },
    viewer: {
      label: "只读访客",
      username: "viewer",
      userName: "许宁",
      email: "viewer@chenguang.ai",
      avatar: "许",
      permSummary: "8 项只读权限",
      permissions: [
        "assistant:use",
        "agent:read", "model:read", "prompt:read", "knowledge:read", "tool:read",
        "conversation:read", "analytics:read"
      ]
    }
  },

  demoAccounts: [
    { username: "admin", password: "123456", role: "管理员", note: "全部权限" },
    { username: "operator", password: "123456", role: "运营人员", note: "业务全操作" },
    { username: "viewer", password: "123456", role: "只读访客", note: "仅查看" }
  ],

  assistant: {
    modelName: "DeepSeek-V3",
    replies: {
      default:
        "这是原型演示回复。当前会话使用平台默认模型 **DeepSeek-V3**，支持多轮上下文与流式输出。\n\n在正式实现中，这里会通过后端 `POST /api/v1/assistant/chat` 返回 SSE 流式内容。你可以继续提问，或尝试清空对话重新开始。",
      rag:
        "知识库《产品手册知识库》中检索到相关说明：\n\n1. 先在「知识库」中上传文档并完成分段；\n2. 在 Agent 配置中选择该知识库与检索策略；\n3. 通过「检索测试」验证召回效果。\n\n需要注意：当前智能助手 MVP 暂未接入知识库检索，该能力规划在 P1 演进阶段。",
      cost:
        "从费用分析来看，近 7 天费用主要集中在 **DeepSeek-V3** 与 **Qwen-Max** 两个模型，占比约 68%。建议：\n\n- 对高频、低复杂度的分类任务切换到轻量模型；\n- 为 Agent 设置最大上下文与超时限制；\n- 定期查看「费用分析」中的调用明细。"
    }
  },

  notifications: [
    { title: "智能客服助手 发布了 v2.3.0", time: "10 分钟前" },
    { title: "知识库「产品手册知识库」文档处理完成", time: "32 分钟前" },
    { title: "模型 Qwen-Max 连接测试通过", time: "1 小时前" }
  ]
};
