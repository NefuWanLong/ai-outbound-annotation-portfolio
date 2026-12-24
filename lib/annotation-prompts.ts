import type { PromptDefinition } from './prompt-registry';
export const annotationDefinitions:PromptDefinition[]=[
 {key:'annotation.base',title:'基础Agent',role:'system',scope:'所有AI预标注请求',source:'agents/annotation-agent.json',defaultContent:'你是专业的对话质量标注专家，负责识别多轮对话中 AI 侧的问题轮次并按规则分类。',variables:[],protocol:'程序输出校验不受配置影响。'},
 {key:'annotation.system',title:'任务、规则包装与输出要求',role:'system',scope:'所有AI预标注请求',source:'app/api/task-items/[id]/ai-labels/route.ts',defaultContent:`{{basePrompt}}

## 任务
逐轮审查下面的多轮对话，找出存在问题的轮次并按规则分类。只标 AI 侧（assistant）轮次；若某问题按业务规则应挂在触发它的用户轮次上，也可标注该用户轮次。

## 标注规则集（只能使用以下类型）
{{ruleBlock}}
## 输出要求
只输出一个 JSON 数组，不要输出任何其它文字。每个元素：
{"turnIndex": <轮次编号>, "problemTypes": ["<规则名>", ...], "severity": "低|中|高", "comment": "<一句话中文说明问题与依据>"}
没有问题的轮次不要输出。没有发现任何问题时输出 []。`,variables:['basePrompt','ruleBlock'],protocol:'JSON数组；轮次、规则枚举、严重度与持久化程序校验保持不变。'},
 {key:'annotation.user',title:'预标注User模板',role:'user',scope:'所有AI预标注请求',source:'app/api/task-items/[id]/ai-labels/route.ts',defaultContent:'请标注以下对话：\n\n{{transcript}}',variables:['transcript'],protocol:'对话仅单次插值，插入的占位符不再次解释。'},
 {key:'annotation.rule',title:'单规则包装',role:'system',scope:'每条启用规则；独立Prompt仍由规则表权威管理',source:'app/api/task-items/[id]/ai-labels/route.ts',defaultContent:'{{number}}. {{name}}{{description}}{{prompt}}',variables:['number','name','description','prompt'],protocol:'规则名称及判定要点来自规则DB，不复制到配置表。'},
];
