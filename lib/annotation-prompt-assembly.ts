type Render=(key:string,values?:Record<string,string>)=>string;
export function assembleAnnotationPrompts(render:Render,rules:{name:string;description:string;prompt:string}[],transcript:string){
 const basePrompt=render('annotation.base');
 const ruleBlock=rules.map((r,i)=>render('annotation.rule',{number:String(i+1),name:r.name,description:r.description?`（说明：${r.description}）`:'',prompt:r.prompt?`\n   AI 判定要点：${r.prompt}`:''})).join('\n');
 return {system:render('annotation.system',{basePrompt,ruleBlock}),user:render('annotation.user',{transcript}),rankingSystem:render('knowledge.rank.system')};
}
