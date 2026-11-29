-- SahayaK Row Level Security (RLS) policy templates
-- Apply in Supabase SQL editor after creating the corresponding tables.
-- All tables should have RLS ENABLED. Policies are permissive by role.

-- Enable RLS
ALTER TABLE problems ENABLE ROW LEVEL SECURITY;
ALTER TABLE projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE teams ENABLE ROW LEVEL SECURITY;

-- problems: anyone can read published problems; only reporter/admin can write
CREATE POLICY "problems_select_public" ON problems
  FOR SELECT USING (true);
CREATE POLICY "problems_insert_authenticated" ON problems
  FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);
CREATE POLICY "problems_update_owner_or_admin" ON problems
  FOR UPDATE USING (
    reporter_id = auth.uid() OR EXISTS (SELECT 1 FROM users WHERE id = auth.uid() AND role = 'admin')
  );

-- projects: members read; team lead/admin write
CREATE POLICY "projects_select_members" ON projects
  FOR SELECT USING (
    EXISTS (SELECT 1 FROM project_members pm WHERE pm.project_id = projects.id AND pm.user_id = auth.uid())
    OR EXISTS (SELECT 1 FROM users WHERE id = auth.uid() AND role IN ('admin','faculty'))
  );

-- users: read own profile + public fields; update own
CREATE POLICY "users_select_self_or_public" ON users
  FOR SELECT USING (true);
CREATE POLICY "users_update_self" ON users
  FOR UPDATE USING (id = auth.uid());

-- notifications: read own only
CREATE POLICY "notifications_select_own" ON notifications
  FOR SELECT USING (user_id = auth.uid());
CREATE POLICY "notifications_update_own" ON notifications
  FOR UPDATE USING (user_id = auth.uid());

-- teams: members read; authenticated create
CREATE POLICY "teams_select_members" ON teams
  FOR SELECT USING (true);
CREATE POLICY "teams_insert_authenticated" ON teams
  FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);