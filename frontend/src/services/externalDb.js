import API from "../api/api";

export async function testExternalDbConnection(databaseUrl) {
  const res = await API.post("/admin/external-db/test", {
    database_url: databaseUrl,
  });
  return res.data;
}

export async function syncToExternalDb(databaseUrl) {
  const res = await API.post("/admin/external-db/sync", {
    database_url: databaseUrl,
  });
  return res.data;
}
