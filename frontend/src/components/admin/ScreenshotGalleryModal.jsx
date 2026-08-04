import React, { useState } from "react";
// import { Icons } from "../ui/Icons.jsx";

export default function ScreenshotGalleryModal({
  modalData,
  onClose,
  onDeleteScreenshot,
  onBulkDelete,
  selectedIds,
  setSelectedIds
}) {
  const [previewImg, setPreviewImg] = useState(null);

  if (!modalData) return null;
  const { user, screenshots, loading } = modalData;

  const toggleSelect = (id) => {
    setSelectedIds(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]);
  };

  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 50, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(0,0,0,0.8)' }}>
      <div className="glass-panel" style={{ width: '90%', maxWidth: '1000px', maxHeight: '90vh', display: 'flex', flexDirection: 'column', background: 'var(--bg-surface)' }}>
        <div className="flex-between p-4" style={{ borderBottom: '1px solid var(--border-color)' }}>
          <h2 className="text-2xl">{user?.name}'s Screenshots</h2>
          <div className="flex-center gap-4">
            {screenshots.length > 0 && (
              <label className="flex-center gap-2 text-sm text-muted" style={{ cursor: 'pointer', marginRight: '1rem' }}>
                <input 
                  type="checkbox" 
                  checked={selectedIds.length === screenshots.length}
                  onChange={(e) => {
                    if (e.target.checked) setSelectedIds(screenshots.map(s => s.id));
                    else setSelectedIds([]);
                  }}
                  style={{ width: '1rem', height: '1rem' }}
                />
                Select All
              </label>
            )}
            {selectedIds.length > 0 && (
              <button className="btn btn-danger" onClick={onBulkDelete}>
                🗑️ Delete Selected ({selectedIds.length})
              </button>
            )}
            <button className="btn btn-secondary" onClick={onClose}>
              ❌
            </button>
          </div>
        </div>
        
        <div className="p-6" style={{ overflowY: 'auto', flex: 1 }}>
          {loading ? (
            <div className="flex-center p-6"><p>Loading screenshots...</p></div>
          ) : screenshots.length === 0 ? (
            <div className="flex-center p-6 text-muted"><p>No screenshots found.</p></div>
          ) : (
            <div className="gallery-grid">
              {screenshots.map(s => (
                <div key={s.id} className="gallery-item">
                  {s.blobUrl ? (
                    <img src={s.blobUrl} className="gallery-img" alt="Screenshot" />
                  ) : (
                    <div className="flex-center h-full text-muted">Error loading image</div>
                  )}
                  <div className="gallery-overlay">
                    <div className="flex-center gap-2">
                      <button className="btn btn-primary" onClick={() => setPreviewImg(s.blobUrl)}>
                        🔍
                      </button>
                      <button className="btn btn-danger" onClick={() => onDeleteScreenshot(s.id)}>
                        🗑️
                      </button>
                    </div>
                  </div>
                  <div style={{ position: 'absolute', top: '0.5rem', left: '0.5rem', zIndex: 10 }}>
                    <input 
                      type="checkbox" 
                      checked={selectedIds.includes(s.id)}
                      onChange={() => toggleSelect(s.id)}
                      style={{ width: '1.25rem', height: '1.25rem', cursor: 'pointer' }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
      
      {previewImg && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 60, background: 'rgba(0,0,0,0.95)', display: 'flex', alignItems: 'center', justifyContent: 'center' }} onClick={() => setPreviewImg(null)}>
          <img src={previewImg} style={{ maxWidth: '95%', maxHeight: '95%', objectFit: 'contain' }} alt="Preview" />
          <button style={{ position: 'absolute', top: '1rem', right: '1rem', color: 'white' }} onClick={() => setPreviewImg(null)}>
            ❌
          </button>
        </div>
      )}
    </div>
  );
}
