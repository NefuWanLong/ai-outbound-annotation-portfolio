export type Phase = 'waiting' | 'active' | 'completed' | 'failed';
export type DisplayRecord = {status:string; completedBatches:number; batchCount:number; mergeProgress?:{completed:number;total:number}|null; ingestionStatus?:string};
export function extractionDisplay(record:DisplayRecord|null, busy:boolean, requestError:string, results:{outcome:string}[]|null) {
 const done=record?.status==='completed';
 const batchesDone=!!record && record.completedBatches===record.batchCount;
 const batch:Phase=done||batchesDone?'completed':record?.status==='failed'?'failed':record?'active':'waiting';
 const merge:Phase=done?'completed':batchesDone?(record?.status==='failed'?'failed':'active'):'waiting';
 const ingestion:Phase=!done?'waiting':busy&&!requestError?'active':record?.ingestionStatus==='failed'?'failed':record?.ingestionStatus==='completed'?'completed':'waiting';
 return {batch,merge,ingestion,batchText:record?`${record.completedBatches}/${record.batchCount} 批次`:'待开始',mergeText:record?.mergeProgress?`${record.mergeProgress.completed}/${record.mergeProgress.total} 处理步数`:(merge==='active'?'处理中（暂无独立进度）':'暂无独立进度'),resultCount:results?.length};
}
