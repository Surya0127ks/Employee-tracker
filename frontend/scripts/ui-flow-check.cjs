const { chromium } = require("playwright");

const baseUrl = "http://127.0.0.1:5173/";
const apiUrl = "http://127.0.0.1:8010";

(async () => {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage();

  page.on("console", (message) => {
    if (message.type() === "error") {
      console.log("console error:", message.text());
    }
  });

  await page.goto(baseUrl, { waitUntil: "networkidle" });

  const email = `ui-flow-${Date.now()}@example.com`;
  const password = "password123";

  await page.getByRole("button", { name: "Register" }).first().click();
  await page.getByLabel("Full name").fill("UI Flow User");
  await page.getByLabel("Work email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: /^Register$/ }).last().click();
  await page.getByText(/Signed in as UI Flow User/).waitFor({
    timeout: 15000,
  });

  const token = await page.evaluate(() =>
    localStorage.getItem("employee-tracker-auth-token"),
  );
  if (!token) {
    throw new Error("Auth token missing after register");
  }

  const sessionText = await page
    .locator(".section-value--truncated")
    .first()
    .textContent();
  if (!sessionText || sessionText.includes("—")) {
    throw new Error("Session ID missing after registration");
  }

  await page.getByRole("button", { name: "Logout" }).click();
  await page.getByText("Welcome back").waitFor({ timeout: 10000 });

  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.getByText(/Signed in as UI Flow User/).waitFor({
    timeout: 15000,
  });

  await page.getByRole("button", { name: "Start" }).click();
  await page.getByText("Running").waitFor({ timeout: 10000 });

  await page.route(`${apiUrl}/health`, (route) => route.abort());
  await page.evaluate(() => window.dispatchEvent(new Event("offline")));
  await page.getByText("Connection interrupted").waitFor({ timeout: 10000 });
  await page
    .getByText("Tracking is paused. Continue when you are ready;")
    .waitFor({ timeout: 10000 });

  await page.getByRole("button", { name: /^Continue$/ }).first().click();
  await page.getByText("Running").waitFor({ timeout: 10000 });

  const elapsed = await page.locator(".section-value--large").textContent();
  console.log(JSON.stringify({ passed: true, email, sessionText, elapsed }));

  await browser.close();
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
