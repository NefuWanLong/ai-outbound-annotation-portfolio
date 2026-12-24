// Legacy manual optimizer configuration is no longer used.
function retired(){return Response.json({error:'旧手动优化配置已取消'},{status:410});}
export const GET=retired;
export const PUT=retired;
export const DELETE=retired;
