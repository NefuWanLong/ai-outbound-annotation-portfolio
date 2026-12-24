// Agent 配置加载器
import fs from 'fs';
import path from 'path';
import type { AgentConfig } from './types';

const AGENTS_DIR = path.join(process.cwd(), 'agents');

export function loadAgentConfig(id: string): AgentConfig {
  const file = path.join(AGENTS_DIR, `${id}.json`);
  if (!fs.existsSync(file)) {
    // 兜底默认配置（annotation-agent）
    return {
      id: 'annotation-agent',
      name: '标注 Agent',
      prompt:
        '你是专业的对话质量标注专家，负责识别多轮对话中 AI 侧的问题轮次并按规则分类。',
      modelId: 'sonnet',
      allowedTools: [],
    };
  }
  return JSON.parse(fs.readFileSync(file, 'utf8')) as AgentConfig;
}
