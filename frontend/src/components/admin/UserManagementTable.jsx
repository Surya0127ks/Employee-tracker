import React from "react";
// import { Icons } from "../ui/Icons.jsx";
import ConfirmModal from "../ui/ConfirmModal.jsx";

export default function UserManagementTable({
  users,
  onEdit,
  onDelete,
  onExpand,
  expandedId,
  usageData,
  usageLoading,
  onViewScreenshots,
}) {
  const formatDate = (dateString) => {
    if (!dateString) return "Unknown";
    const d = new Date(dateString);
    return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
  };

  return (
    <div className="admin-table-shell">
      <div className="admin-table-overflow">
        <table className="admin-table">
          <thead>
            <tr>
              <th>Employee</th>
              <th>Role</th>
              <th>Joined</th>
              <th>Stats</th>
              <th className="actions-header">Actions</th>
            </tr>
          </thead>
          <tbody>
            {users.length === 0 ? (
              <tr>
                <td colSpan="5" className="no-results-row">
                  No users found.
                </td>
              </tr>
            ) : (
              users.map((u) => (
                <React.Fragment key={u.id}>
                  <tr className={expandedId === u.id ? "expanded-row" : ""}>
                    <td>
                      <div className="user-cell">
                        <span className="user-name">{u.name}</span>
                        <span className="user-email">{u.email}</span>
                      </div>
                    </td>
                    <td>
                      <span className={u.is_admin ? "status-badge status-badge--admin" : "status-badge status-badge--user"}>
                        {u.is_admin ? "Admin" : "User"}
                      </span>
                    </td>
                    <td className="cell-muted">{formatDate(u.created_at)}</td>
                    <td>
                      <div className="stats-grid">
                        <div>
                          <div className="stats-label">Screenshots</div>
                          <div className="stats-value">{u.total_screenshots || 0}</div>
                        </div>
                        <div>
                          <div className="stats-label">Sessions</div>
                          <div className="stats-value">{u.total_sessions || 0}</div>
                        </div>
                      </div>
                    </td>
                    <td className="actions-cell">
                      <button className="btn btn-secondary btn-compact" onClick={() => onExpand(u)} title="Detailed Stats">
                        📈 Stats
                      </button>
                      <button className="btn btn-secondary btn-compact" onClick={() => onViewScreenshots(u)} title="View Screenshots">
                        🖼️ Pics
                      </button>
                      <button className="btn btn-primary btn-compact" onClick={() => onEdit(u)} title="Edit User">
                        ✏️ Edit
                      </button>
                      <button className="btn btn-danger btn-compact" onClick={() => onDelete(u.id, u.name)} title="Delete User">
                        🗑️ Delete
                      </button>
                    </td>
                  </tr>
                  {expandedId === u.id && (
                    <tr className="expanded-row-details">
                      <td colSpan="5">
                        <div className="expanded-details-card">
                          {usageLoading ? (
                            <p className="cell-muted">Loading detailed stats...</p>
                          ) : usageData?.data ? (
                            <div className="expanded-details-grid">
                              <div>
                                <div className="expanded-label">Total Hours (7d)</div>
                                <div className="expanded-value">
                                  {usageData.data.weekly_seconds ? (usageData.data.weekly_seconds / 3600).toFixed(1) : 0}h
                                </div>
                              </div>
                              <div>
                                <div className="expanded-label">All-Time Sessions</div>
                                <div className="expanded-value">{usageData.data.total_sessions || 0}</div>
                              </div>
                              <div>
                                <div className="expanded-label">All-Time Screenshots</div>
                                <div className="expanded-value">{usageData.data.total_screenshots || 0}</div>
                              </div>
                            </div>
                          ) : (
                            <p className="text-danger">Failed to load detailed stats</p>
                          )}
                        </div>
                      </td>
                    </tr>
                  )}
                </React.Fragment>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
