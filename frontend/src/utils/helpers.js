export const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export function validateEmail(value) {
  return typeof value === "string" && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}
