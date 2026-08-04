import React from "react";
// import { Icons } from "../ui/Icons.jsx";

export default function UsageStatsSection({ stats }) {
  return (
    <div className="dashboard-grid mb-4" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))' }}>
      <div className="stat-card">
        <div className="flex-between text-muted text-sm mb-2">
          <span>Total Employees</span>
          <span>👥</span>
        </div>
        <div className="stat-card-val stat-card-large">{stats.total}</div>
      </div>
      <div className="stat-card">
        <div className="flex-between text-muted text-sm mb-2">
          <span>Total Sessions</span>
          <span>⏱️</span>
        </div>
        <div className="stat-card-val stat-card-large">{stats.sessions || 0}</div>
      </div>
      <div className="stat-card">
        <div className="flex-between text-muted text-sm mb-2">
          <span>Total Screenshots</span>
          <span>🖼️</span>
        </div>
        <div className="stat-card-val stat-card-large">{stats.screenshots || 0}</div>
      </div>
      <div className="stat-card">
        <div className="flex-between text-muted text-sm mb-2">
          <span>System Admins</span>
          <span>🛡️</span>
        </div>
        <div className="stat-card-val stat-card-large">{stats.admins}</div>
      </div>
    </div>
  );
}
