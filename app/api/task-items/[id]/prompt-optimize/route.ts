// Manual optimization has been replaced by automatic post-review processing.
function retired() {return Response.json({error:'手动优化已取消'},{status:410});}
export const GET=retired;
export const POST=retired;
