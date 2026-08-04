import React, { useState, useEffect } from "react";

export default function EditUserModal({ user, onClose, onSave }) {
  const [formData, setFormData] = useState({
    name: "",
    email: "",
    password: "",
    workday_hours: 8,
  });
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (user) {
      setFormData({
        name: user.name || "",
        email: user.email || "",
        password: "", // Keep password blank initially
        workday_hours: user.workday_hours || 8,
      });
    }
  }, [user]);

  if (!user) return null;

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({
      ...prev,
      [name]: name === "workday_hours" ? parseInt(value) || 8 : value,
    }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    
    // Only send fields that were changed. Password is only sent if provided.
    const payload = {};
    if (formData.name !== user.name) payload.name = formData.name;
    if (formData.email !== user.email) payload.email = formData.email;
    if (formData.workday_hours !== user.workday_hours) payload.workday_hours = formData.workday_hours;
    if (formData.password.trim().length > 0) payload.password = formData.password;

    await onSave(user.id, payload);
    setLoading(false);
  };

  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 60, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(0,0,0,0.8)' }}>
      <div className="glass-panel" style={{ width: '90%', maxWidth: '500px', background: 'var(--bg-surface)' }}>
        <div className="flex-between p-4" style={{ borderBottom: '1px solid var(--border-color)' }}>
          <h2 className="text-xl">Edit Employee</h2>
          <button className="btn btn-secondary" onClick={onClose} style={{ padding: '0.25rem 0.5rem' }}>
            ❌
          </button>
        </div>
        
        <form onSubmit={handleSubmit} className="p-6">
          <div style={{ marginBottom: '1rem' }}>
            <label className="text-sm text-muted" style={{ display: 'block', marginBottom: '0.25rem' }}>Full Name</label>
            <input 
              type="text" 
              name="name" 
              className="input-field" 
              value={formData.name} 
              onChange={handleChange} 
              required
            />
          </div>
          <div style={{ marginBottom: '1rem' }}>
            <label className="text-sm text-muted" style={{ display: 'block', marginBottom: '0.25rem' }}>Email Address</label>
            <input 
              type="email" 
              name="email" 
              className="input-field" 
              value={formData.email} 
              onChange={handleChange} 
              required
            />
          </div>
          <div style={{ marginBottom: '1rem' }}>
            <label className="text-sm text-muted" style={{ display: 'block', marginBottom: '0.25rem' }}>Workday Hours</label>
            <input 
              type="number" 
              name="workday_hours" 
              className="input-field" 
              min="1" 
              max="24"
              value={formData.workday_hours} 
              onChange={handleChange} 
              required
            />
          </div>
          
          <div style={{ marginBottom: '1.5rem', padding: '1rem', background: 'rgba(255,255,255,0.02)', borderRadius: 'var(--radius-md)', border: '1px solid var(--border-color)' }}>
            <h3 className="text-md mb-2">Change Password</h3>
            <p className="text-xs text-muted mb-2">Leave blank to keep the current password.</p>
            <label className="text-sm text-muted" style={{ display: 'block', marginBottom: '0.25rem' }}>New Password</label>
            <input 
              type="text" 
              name="password" 
              className="input-field" 
              placeholder="Enter new password"
              value={formData.password} 
              onChange={handleChange} 
              minLength="6"
            />
          </div>

          <div className="flex-between">
            <button type="button" className="btn btn-secondary" onClick={onClose} disabled={loading}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={loading}>
              {loading ? "Saving..." : "Save Changes"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
