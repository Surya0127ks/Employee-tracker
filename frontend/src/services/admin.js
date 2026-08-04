import API from "../api/api";

export async function getUsers() {
  const res = await API.get("/admin/users");
  return res.data;
}

export async function updateUser(userId, data) {
  const res = await API.put(`/admin/users/${userId}`, data);
  return res.data;
}

export async function deleteUser(userId) {
  const res = await API.delete(`/admin/users/${userId}`);
  return res.data;
}

export async function getUserScreenshots(userId) {
  const res = await API.get(`/admin/users/${userId}/screenshots`);
  return res.data;
}

export async function getUserUsageStats(userId) {
  const res = await API.get(`/admin/users/${userId}/usage`);
  return res.data;
}

export async function deleteScreenshot(screenshotId) {
  const res = await API.delete(`/admin/screenshots/${screenshotId}`);
  return res.data;
}

export async function deleteScreenshots(screenshotIds) {
  const res = await API.post(`/admin/screenshots/bulk-delete`, {
    screenshot_ids: screenshotIds,
  });
  return res.data;
}

export async function makeUserAdmin(userId) {
  const res = await API.post(`/admin/users/${userId}/make-admin`);
  return res.data;
}

export async function setUserAdminLevel(userId, adminLevel) {
  const res = await API.post(`/admin/users/${userId}/set-admin-level`, {
    admin_level: adminLevel,
  });
  return res.data;
}

export async function removeUserAdmin(userId) {
  const res = await API.post(`/admin/users/${userId}/remove-admin`);
  return res.data;
}

export async function getAdminLevels() {
  const res = await API.get("/admin/admin-levels");
  return res.data;
}
