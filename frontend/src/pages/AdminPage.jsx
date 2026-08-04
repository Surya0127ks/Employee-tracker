import React, { useState, useEffect, useCallback, useMemo } from "react";
import { getUsers, deleteUser, getUserScreenshots, getUserUsageStats, deleteScreenshot, deleteScreenshots, updateUser } from "../services/admin";
import { logoutUser } from "../services/auth";
import Toast from "../components/ui/Toast.jsx";
// import { Icons } from "../components/ui/Icons.jsx";
import UserManagementTable from "../components/admin/UserManagementTable.jsx";
import UsageStatsSection from "../components/admin/UsageStatsSection.jsx";
import ScreenshotGalleryModal from "../components/admin/ScreenshotGalleryModal.jsx";
import EditUserModal from "../components/admin/EditUserModal.jsx";
import API from "../api/api";

export default function AdminPage({ user, onLogout }) {
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [expandedId, setExpandedId] = useState(null);
  const [usageData, setUsageData] = useState(null);
  const [usageLoading, setUsageLoading] = useState(false);
  const [ssModal, setSsModal] = useState(null);
  const [selSsIds, setSelSsIds] = useState([]);
  const [searchQ, setSearchQ] = useState("");
  const [editUserModal, setEditUserModal] = useState(null);
  const [themeMode, setThemeMode] = useState(
    () => localStorage.getItem("employee-tracker-theme") || "dark"
  );
  
  const [toastMsg, setToastMsg] = useState("");
  const [toastVar, setToastVar] = useState("info");
  
  const showToast = useCallback((msg, variant = "info") => {
    setToastMsg(msg);
    setToastVar(variant);
    setTimeout(() => setToastMsg(""), 3400);
  }, []);

  async function loadUsers() {
    setLoading(true);
    try {
      const data = await getUsers();
      setUsers(data);
    } catch (err) {
      showToast(err?.response?.data?.detail || "Failed to load users", "error");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { loadUsers(); }, []);

  useEffect(() => {
    document.documentElement.dataset.theme = themeMode;
    localStorage.setItem("employee-tracker-theme", themeMode);
  }, [themeMode]);

  const toggleTheme = () =>
    setThemeMode((c) => (c === "dark" ? "light" : "dark"));

  const filteredUsers = useMemo(() => {
    if (!searchQ.trim()) return users;
    const q = searchQ.toLowerCase().trim();
    return users.filter(u => u.name.toLowerCase().includes(q) || u.email.toLowerCase().includes(q));
  }, [users, searchQ]);

  const stats = useMemo(() => {
    const total = users.length;
    const admins = users.filter(u => u.is_admin).length;
    const hrs = users.reduce((s, u) => s + (u.workday_hours || 8), 0);
    const sessions = users.reduce((s, u) => s + (u.total_sessions || 0), 0);
    const screenshots = users.reduce((s, u) => s + (u.total_screenshots || 0), 0);
    return { 
      total, 
      admins, 
      avgHrs: total ? (hrs / total).toFixed(1) : "—",
      sessions,
      screenshots
    };
  }, [users]);

  async function handleExpand(u) {
    if (expandedId === u.id) {
      setExpandedId(null); setUsageData(null); return;
    }
    setExpandedId(u.id);
    setUsageLoading(true);
    try {
      const data = await getUserUsageStats(u.id);
      setUsageData({ data });
    } catch {
      showToast("Failed to load stats", "error");
      setUsageData({ error: true });
    } finally {
      setUsageLoading(false);
    }
  }

  async function handleViewScreenshots(u) {
    setSsModal({ user: u, screenshots: [], loading: true });
    try {
      const data = await getUserScreenshots(u.id);
      const withBlobs = await Promise.all(data.map(async s => {
        try {
          const r = await API.get(s.image_url, { responseType: "blob" });
          return { ...s, blobUrl: URL.createObjectURL(r.data) };
        } catch {
          return { ...s, blobUrl: null };
        }
      }));
      setSsModal({ user: u, screenshots: withBlobs, loading: false });
      setSelSsIds([]);
    } catch {
      showToast("Failed to load screenshots", "error");
      setSsModal(null);
    }
  }

  async function handleDeleteScreenshot(id) {
    try {
      await deleteScreenshot(id);
      setSsModal(p => ({ ...p, screenshots: p.screenshots.filter(s => s.id !== id) }));
      showToast("Screenshot deleted", "success");
    } catch {
      showToast("Failed to delete screenshot", "error");
    }
  }

  async function handleBulkDelete() {
    try {
      const res = await deleteScreenshots(selSsIds);
      setSsModal(p => ({ ...p, screenshots: p.screenshots.filter(s => !selSsIds.includes(s.id)) }));
      setSelSsIds([]);
      showToast(res.message || "Deleted", "success");
    } catch {
      showToast("Failed to bulk delete", "error");
    }
  }

  const handleLogoutAdmin = async () => {
    try { await logoutUser(); } catch (err) { /* ignore */ }
    onLogout();
  };

  const handleEditUserSave = async (userId, payload) => {
    try {
      const updated = await updateUser(userId, payload);
      setUsers(p => p.map(u => u.id === userId ? { ...u, ...updated } : u));
      setEditUserModal(null);
      showToast("User updated successfully", "success");
    } catch (err) {
      showToast(err?.response?.data?.detail || "Failed to update user", "error");
    }
  };

  const handleDeleteUser = async (userId, userName) => {
    if (!window.confirm(`Are you sure you want to completely delete ${userName}?`)) {
      return;
    }
    try {
      await deleteUser(userId);
      setUsers(p => p.filter(u => u.id !== userId));
      showToast(`${userName} has been deleted.`, "success");
    } catch (err) {
      showToast(err?.response?.data?.detail || "Failed to delete user", "error");
    }
  };

  return (
    <div className="app-container">
      <Toast message={toastMsg} variant={toastVar} />
      
      <header className="dashboard-header">
        <div className="flex-center gap-2">
          <div className="flex-center" style={{ width: 40, height: 40, background: 'var(--primary)', borderRadius: 'var(--radius-lg)', color: 'white' }}>
            🛡️
          </div>
          <h1 className="text-2xl">Admin Dashboard</h1>
        </div>
        <div className="flex-center gap-4">
          <div className="text-sm">Welcome, <strong>{user.name}</strong></div>
          <button type="button" onClick={toggleTheme} className="btn btn-primary theme-toggle-btn">
            {themeMode === "dark" ? "☀ Light mode" : "🌙 Dark mode"}
          </button>
          <button className="btn btn-secondary" onClick={handleLogoutAdmin}>
            🚪 Logout
          </button>
        </div>
      </header>

      <main className="main-content animate-fade-in">
        <UsageStatsSection stats={stats} />
        
        <div className="flex-between" style={{ marginBottom: '1.5rem' }}>
          <h2 className="text-2xl">Employee Directory</h2>
          <div style={{ width: '300px' }}>
            <input 
              type="text" 
              className="input-field" 
              placeholder="Search users..." 
              value={searchQ}
              onChange={e => setSearchQ(e.target.value)}
            />
          </div>
        </div>
        
        {loading ? (
          <div className="flex-center p-6"><p>Loading directory...</p></div>
        ) : (
          <UserManagementTable 
            users={filteredUsers}
            onExpand={handleExpand}
            expandedId={expandedId}
            usageData={usageData}
            usageLoading={usageLoading}
            onViewScreenshots={handleViewScreenshots}
            onEdit={setEditUserModal}
            onDelete={handleDeleteUser}
          />
        )}
      </main>
      
      <ScreenshotGalleryModal 
        modalData={ssModal}
        onClose={() => setSsModal(null)}
        onDeleteScreenshot={handleDeleteScreenshot}
        onBulkDelete={handleBulkDelete}
        selectedIds={selSsIds}
        setSelectedIds={setSelSsIds}
      />

      <EditUserModal 
        user={editUserModal}
        onClose={() => setEditUserModal(null)}
        onSave={handleEditUserSave}
      />
    </div>
  );
}
