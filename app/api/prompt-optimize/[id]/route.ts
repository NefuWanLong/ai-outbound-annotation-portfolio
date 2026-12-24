// Manual proposal application is retired: generated prompts apply automatically.
function retired(){return Response.json({error:'手动提案应用已取消'},{status:410});}
export const PUT=retired;
export const DELETE=retired;
