import { redirect } from 'next/navigation';

// 标注员角色已移除（登录经公司 LDAP 认证，全员管理员）：
// 「我的任务」视角收敛到管理端「任务管理」，本页仅作跳转兼容旧链接
export default function AnnotatePage() {
  redirect('/admin/tasks');
}
