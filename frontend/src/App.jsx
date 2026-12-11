import { Navigate, Outlet, Route, Routes, useLocation } from 'react-router'
import { useApp } from './AppContext'
import AppLayout from './layout/AppLayout'
import Login from './pages/Login'
import Dashboard from './pages/Dashboard'
import MyTasks from './pages/MyTasks'
import Projects from './pages/Projects'
import Gantt from './pages/Gantt'
import Kanban from './pages/Kanban'
import Docs from './pages/Docs'
import Agent from './pages/Agent'
import Permissions from './pages/Permissions'
import Mcp from './pages/Mcp'
import Llm from './pages/Llm'

function RequireAuth({ children }) {
  const { user, booting } = useApp()
  const loc = useLocation()
  if (booting) return null
  if (!user) return <Navigate to="/login" replace state={{ from: loc.pathname }} />
  return children
}

// 관리 화면 · 관리자가 아니면 대시보드로 (주소를 직접 치거나, 관리자가 로그아웃한 화면에서 다른 사람이 로그인해도 · 데이터는 서버가 403 으로 막음)
function AdminOnly() {
  const { user } = useApp()
  return user?.role === 'admin' ? <Outlet /> : <Navigate to="/dashboard" replace />
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route element={<RequireAuth><AppLayout /></RequireAuth>}>
        <Route path="/dashboard" element={<Dashboard />} />
        <Route path="/my" element={<MyTasks />} />
        <Route path="/projects" element={<Projects />} />
        <Route path="/gantt" element={<Gantt />} />
        <Route path="/kanban" element={<Kanban />} />
        <Route path="/docs" element={<Docs />} />
        <Route path="/agent" element={<Agent />} />
        <Route element={<AdminOnly />}>
          <Route path="/admin/permissions" element={<Permissions />} />
          <Route path="/admin/mcp" element={<Mcp />} />
          <Route path="/admin/llm" element={<Llm />} />
        </Route>
      </Route>
      <Route path="*" element={<Navigate to="/dashboard" replace />} />
    </Routes>
  )
}
