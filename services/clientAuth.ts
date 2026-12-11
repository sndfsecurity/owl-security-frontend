
export function handleClientUnauthorized(
  response: Response
): boolean {
  if (
    response.status !== 401 ||
    typeof window === "undefined"
  ) {
    return false;
  }

  const role = localStorage.getItem("role");

  // Never clear an Admin session.
  if (role !== "CLIENT") {
    return false;
  }

  // Prevent repeated redirects from multiple API requests.
  if (
    window.location.pathname === "/login"
  ) {
    return true;
  }

  localStorage.clear();

  window.location.replace("/login");

  return true;
}
