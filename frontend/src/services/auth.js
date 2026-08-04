import API from "../api/api";

export async function registerUser(payload) {
  const res = await API.post("/auth/register", payload);
  const data = res.data || res;
  const token = data?.token || data?.access_token || data?.auth_token;
  if (token) localStorage.setItem("employee-tracker-auth-token", token);
  const user = data?.user || data;
  return user;
}

export async function loginUser(payload) {
  const res = await API.post("/auth/login", payload);
  const token =
    res?.data?.token || res?.data?.access_token || res?.data?.auth_token;
  if (token) localStorage.setItem("employee-tracker-auth-token", token);
  const user = res.data?.user || res.data || res;
  if (user?.is_admin) {
    localStorage.setItem("employee-tracker-admin", "true");
  } else {
    localStorage.removeItem("employee-tracker-admin");
  }
  if (user?.workday_hours != null) {
    localStorage.setItem(
      "employee-tracker-workday",
      String(user.workday_hours),
    );
  }
  return user;
}

export async function adminLoginUser(payload) {
  const res = await API.post("/admin/login", payload);
  const token =
    res?.data?.token || res?.data?.access_token || res?.data?.auth_token;
  if (token) localStorage.setItem("employee-tracker-auth-token", token);
  const user = res.data?.user || res.data || res;
  localStorage.setItem("employee-tracker-admin", "true");
  if (user?.workday_hours != null) {
    localStorage.setItem(
      "employee-tracker-workday",
      String(user.workday_hours),
    );
  }
  return user;
}

export async function checkAdminExists() {
  try {
    const res = await API.get("/auth/admin-exists");
    return res.data?.admin_exists ?? true;
  } catch {
    return true; // Assume admin exists on error
  }
}

export async function fetchCurrentUser() {
  const res = await API.get("/auth/me");
  return res.data;
}

export function clearStoredToken() {
  localStorage.removeItem("employee-tracker-auth-token");
  localStorage.removeItem("employee-tracker-admin");
}

export async function logoutUser() {
  try {
    await API.post("/auth/logout");
  } catch (err) {
    // ignore
  }
  clearStoredToken();
}
