-- 移除标注员角色：仅保留管理员（登录经公司 LDAP 认证）
-- 存量标注员成员一并升级为管理员；CHECK 约束改为 admin-only

-- 1. 存量标注员 → 管理员（先改数据再改约束）
UPDATE vbe44tzkgsjg_members SET role = 'admin' WHERE role <> 'admin';

-- 2. 替换 CHECK 约束为 admin-only
ALTER TABLE vbe44tzkgsjg_members DROP CONSTRAINT IF EXISTS vbe44tzkgsjg_members_role_check;
ALTER TABLE vbe44tzkgsjg_members
  ADD CONSTRAINT vbe44tzkgsjg_members_role_check CHECK (role = 'admin');

-- 3. 默认值同步为 admin
ALTER TABLE vbe44tzkgsjg_members ALTER COLUMN role SET DEFAULT 'admin';
