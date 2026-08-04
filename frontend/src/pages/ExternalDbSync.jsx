import { useState } from "react";

const DB_TYPES = {
  postgresql: {
    label: "PostgreSQL",
    defaultPort: "5432",
    driver: "psycopg2",
    buildUrl: (u, p, h, po, d) =>
      `postgresql+psycopg2://${u}:${p}@${h}:${po || "5432"}/${d}`,
  },
  mysql: {
    label: "MySQL",
    defaultPort: "3306",
    driver: "mysqlconnector",
    buildUrl: (u, p, h, po, d) =>
      `mysql+mysqlconnector://${u}:${p}@${h}:${po || "3306"}/${d}`,
  },
  mssql: {
    label: "SQL Server",
    defaultPort: "1433",
    driver: "pyodbc",
    buildUrl: (u, p, h, po, d) =>
      `mssql+pyodbc://${u}:${p}@${h}:${po || "1433"}/${d}?driver=ODBC+Driver+17+for+SQL+Server`,
  },
};

import {
  testExternalDbConnection,
  syncToExternalDb,
} from "../services/externalDb";

export default function ExternalDbSync({ showToast }) {
  const [expanded, setExpanded] = useState(false);
  const [dbType, setDbType] = useState("postgresql");
  const [host, setHost] = useState("");
  const [port, setPort] = useState("5432");
  const [dbName, setDbName] = useState("");
  const [dbUser, setDbUser] = useState("");
  const [dbPass, setDbPass] = useState("");
  const [testing, setTesting] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [testResult, setTestResult] = useState(null);
  const [syncResult, setSyncResult] = useState(null);

  const currentDb = DB_TYPES[dbType] || DB_TYPES.postgresql;

  const buildConnectionString = () => {
    return currentDb.buildUrl(dbUser, dbPass, host, port, dbName);
  };

  const handleDbTypeChange = (newType) => {
    setDbType(newType);
    setPort(DB_TYPES[newType].defaultPort);
    setTestResult(null);
    setSyncResult(null);
  };

  const handleTest = async () => {
    const url = buildConnectionString();
    if (!host || !dbName || !dbUser) {
      showToast("Please fill in Host, Database Name, and Username", "error");
      return;
    }
    setTesting(true);
    setTestResult(null);
    setSyncResult(null);
    try {
      const res = await testExternalDbConnection(url);
      setTestResult(res);
      showToast(res.message || "Connection successful", "success");
    } catch (err) {
      const msg =
        err?.response?.data?.detail || err?.message || "Connection failed";
      setTestResult({ status: "error", message: msg });
      showToast(msg, "error");
    } finally {
      setTesting(false);
    }
  };

  const handleSync = async () => {
    const url = buildConnectionString();
    if (!host || !dbName || !dbUser) {
      showToast("Please fill in all required fields", "error");
      return;
    }
    setSyncing(true);
    setSyncResult(null);
    try {
      const res = await syncToExternalDb(url);
      setSyncResult(res);
      const recordMsg = res.synced_records
        ? ` (${res.synced_records.users} users, ${res.synced_records.work_sessions} sessions, ${res.synced_records.screenshots} screenshots)`
        : "";
      showToast(`Data synced successfully!${recordMsg}`, "success");
    } catch (err) {
      const msg = err?.response?.data?.detail || err?.message || "Sync failed";
      setSyncResult({ status: "error", message: msg });
      showToast(msg, "error");
    } finally {
      setSyncing(false);
    }
  };

  const inputStyle = {
    width: "100%",
    padding: "8px 10px",
    borderRadius: "6px",
    border: "1px solid var(--border-color, #0f3460)",
    background: "var(--bg-input, rgba(255,255,255,0.05))",
    color: "var(--text-primary)",
    fontSize: "0.85rem",
    outline: "none",
    boxSizing: "border-box",
  };

  const labelStyle = {
    fontSize: "0.75rem",
    display: "block",
    marginBottom: "2px",
    color: "var(--text-secondary, #8892b0)",
  };

  return (
    <div style={{ marginBottom: "16px" }}>
      <div
        onClick={() => setExpanded((p) => !p)}
        style={{
          cursor: "pointer",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          padding: "10px 14px",
          background: "var(--bg-secondary, #1a1a2e)",
          borderRadius: "8px",
          userSelect: "none",
          border: "1px solid var(--border-color, #0f3460)",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
          <span>🗄️</span>
          <span style={{ fontWeight: 600, fontSize: "0.85rem" }}>
            External Database (Export Data)
          </span>
        </div>
        <span
          style={{
            transform: expanded ? "rotate(180deg)" : "",
            transition: "transform 0.2s",
            fontSize: "0.75rem",
          }}
        >
          ▼
        </span>
      </div>

      {expanded && (
        <div
          style={{
            padding: "14px",
            background: "var(--bg-primary, #16213e)",
            borderRadius: "0 0 8px 8px",
            border: "1px solid var(--border-color, #0f3460)",
            borderTop: "none",
          }}
        >
          <p
            style={{
              fontSize: "0.8rem",
              opacity: 0.7,
              marginBottom: "12px",
              color: "var(--text-secondary, #8892b0)",
            }}
          >
            Connect to an external database to export all local SQLite data.
          </p>

          {/* Database Type Selector */}
          <div
            style={{
              display: "flex",
              gap: "6px",
              marginBottom: "12px",
              flexWrap: "wrap",
            }}
          >
            {Object.entries(DB_TYPES).map(([key, db]) => (
              <button
                key={key}
                onClick={() => handleDbTypeChange(key)}
                style={{
                  padding: "6px 14px",
                  borderRadius: "6px",
                  border:
                    dbType === key
                      ? "2px solid var(--primary, #00d2ff)"
                      : "1px solid var(--border-color, #0f3460)",
                  background:
                    dbType === key
                      ? "rgba(0,210,255,0.15)"
                      : "var(--bg-secondary, #1a1a2e)",
                  color: "var(--text-primary)",
                  cursor: "pointer",
                  fontSize: "0.8rem",
                  fontWeight: dbType === key ? 600 : 400,
                }}
              >
                {db.label}
              </button>
            ))}
          </div>

          <div
            style={{
              display: "grid",
              gap: "8px",
              gridTemplateColumns: "1fr 1fr",
            }}
          >
            <div>
              <label style={labelStyle}>Host *</label>
              <input
                style={inputStyle}
                placeholder="localhost or 192.168.1.5"
                value={host}
                onChange={(e) => setHost(e.target.value)}
              />
            </div>
            <div>
              <label style={labelStyle}>Port</label>
              <input
                style={inputStyle}
                value={port}
                onChange={(e) => setPort(e.target.value)}
              />
            </div>
            <div>
              <label style={labelStyle}>Database Name *</label>
              <input
                style={inputStyle}
                placeholder="employee_tracker"
                value={dbName}
                onChange={(e) => setDbName(e.target.value)}
              />
            </div>
            <div>
              <label style={labelStyle}>Username *</label>
              <input
                style={inputStyle}
                placeholder={dbType === "postgresql" ? "postgres" : "root"}
                value={dbUser}
                onChange={(e) => setDbUser(e.target.value)}
              />
            </div>
            <div style={{ gridColumn: "span 2" }}>
              <label style={labelStyle}>Password</label>
              <input
                style={inputStyle}
                type="password"
                placeholder="Enter password"
                value={dbPass}
                onChange={(e) => setDbPass(e.target.value)}
              />
            </div>
          </div>

          <div style={{ marginTop: "8px" }}>
            <code
              style={{
                fontSize: "0.7rem",
                opacity: 0.5,
                wordBreak: "break-all",
                color: "var(--text-secondary, #8892b0)",
              }}
            >
              Connection string: {buildConnectionString()}
            </code>
          </div>

          <div style={{ display: "flex", gap: "8px", marginTop: "10px" }}>
            <button
              className="btn btn-sm"
              onClick={handleTest}
              disabled={testing}
              style={{ flex: 1 }}
            >
              {testing ? "Testing..." : "Test Connection"}
            </button>
            <button
              className="btn btn-sm btn-primary"
              onClick={handleSync}
              disabled={syncing}
              style={{ flex: 1 }}
            >
              {syncing ? "Syncing..." : "Sync Now"}
            </button>
          </div>

          {testResult && (
            <div
              style={{
                padding: "6px 10px",
                borderRadius: "4px",
                fontSize: "0.8rem",
                marginTop: "8px",
                background:
                  testResult.status === "ok"
                    ? "rgba(0,200,83,0.1)"
                    : "rgba(255,68,68,0.1)",
                color:
                  testResult.status === "ok"
                    ? "rgb(0,200,83)"
                    : "rgb(255,68,68)",
                borderLeft: `3px solid ${testResult.status === "ok" ? "rgb(0,200,83)" : "rgb(255,68,68)"}`,
              }}
            >
              {testResult.status === "ok" ? "✅ " : "❌ "}
              {testResult.message}
            </div>
          )}

          {syncResult && (
            <div
              style={{
                padding: "6px 10px",
                borderRadius: "4px",
                fontSize: "0.8rem",
                marginTop: "8px",
                background:
                  syncResult.status !== "error"
                    ? "rgba(0,200,83,0.1)"
                    : "rgba(255,68,68,0.1)",
                color:
                  syncResult.status !== "error"
                    ? "rgb(0,200,83)"
                    : "rgb(255,68,68)",
                borderLeft: `3px solid ${syncResult.status !== "error" ? "rgb(0,200,83)" : "rgb(255,68,68)"}`,
              }}
            >
              {syncResult.status !== "error" ? "✅ " : "❌ "}
              {syncResult.message}
              {syncResult.synced_records && (
                <div
                  style={{
                    marginTop: "2px",
                    fontSize: "0.75rem",
                    opacity: 0.8,
                  }}
                >
                  Synced: {syncResult.synced_records.users} users,{" "}
                  {syncResult.synced_records.work_sessions} sessions,{" "}
                  {syncResult.synced_records.screenshots} screenshots
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
