import { Navigate, Route, Routes } from "react-router-dom";
import { useAuth } from "./context";
import Landing from "./pages/Landing";
import { Login, Signup } from "./pages/Auth";
import Shell from "./components/Shell";
import Chats from "./pages/Chats";
import Settings from "./pages/Settings";
import Admin from "./pages/Admin";
import Install from "./pages/Install";
import Feed from "./pages/Feed";
import People from "./pages/People";
import Storage from "./pages/Storage";
import Activity from "./pages/Activity";

function Protected({ children, admin }) {
  const { user } = useAuth();
  if (user === undefined) return <div className="splash"><div className="spinner" /></div>;
  if (!user) return <Navigate to="/login" replace />;
  if (admin && !user.isAdmin) return <Navigate to="/app/feed" replace />;
  return children;
}

function GuestOnly({ children }) {
  const { user } = useAuth();
  if (user === undefined) return <div className="splash"><div className="spinner" /></div>;
  return user ? <Navigate to="/app/feed" replace /> : children;
}

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<GuestOnly><Landing /></GuestOnly>} />
      <Route path="/login" element={<GuestOnly><Login /></GuestOnly>} />
      <Route path="/signup" element={<GuestOnly><Signup /></GuestOnly>} />
      <Route path="/install" element={<Install />} />
      <Route path="/app" element={<Protected><Shell /></Protected>}>
        <Route index element={<Navigate to="feed" replace />} />
        <Route path="chats" element={<Chats />} />
        <Route path="chats/:userId" element={<Chats />} />
        <Route path="feed" element={<Feed />} />
        <Route path="people" element={<People />} />
        <Route path="status" element={<Navigate to="/app/feed" replace />} />
        <Route path="activity" element={<Activity />} />
        <Route path="storage" element={<Storage />} />
        <Route path="settings" element={<Settings />} />
        <Route path="admin" element={<Protected admin><Admin /></Protected>} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
