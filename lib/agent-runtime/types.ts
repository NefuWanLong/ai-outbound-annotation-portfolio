// Agent Runtime 类型定义（define-agent 规范）
export interface AgentConfig {
  id: string;
  name: string;
  prompt: string;
  modelId?: string;
  allowedTools?: string[];
}

export interface AgentRuntimeConfig {
  provider: unknown;
  systemPrompt: string;
}
