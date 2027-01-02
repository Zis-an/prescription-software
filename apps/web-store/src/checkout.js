/**
 * Opens the gateway. In the desktop app it must never load in this window, which
 * has the desktop bridge: it runs in a separate one and the result comes back.
 * Resolves to null in a browser, where the page itself navigates away.
 */
export async function openGateway(session, { desktop, navigate }) {
  let url;
  try {
    url = new URL(String(session?.gatewayPageUrl || ""));
  } catch {
    throw new Error("SSLCommerz did not return a payment page");
  }
  if (url.protocol !== "https:") throw new Error("The payment page address is not secure");
  if (!desktop) {
    navigate(url.href);
    return null;
  }
  if (typeof desktop.openPayment !== "function") {
    throw new Error("Update the Clinical OS desktop app to pay here.");
  }
  const result = await desktop.openPayment(url.href, session.tranId);
  return result?.pay || "error";
}
