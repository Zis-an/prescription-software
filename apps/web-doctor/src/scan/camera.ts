/** Why the camera did not open, in words the doctor can act on. `instead` is what else they can do: "type the patient ID". */
export function cameraProblem(e: unknown, instead: string): string {
  const name = e instanceof Error ? e.name : "";
  const other = `${instead.charAt(0).toUpperCase()}${instead.slice(1)} instead.`;
  if (name === "NotAllowedError" || name === "SecurityError") return `The camera is blocked. Allow it for this site in the browser, or ${instead}.`;
  if (name === "NotFoundError" || name === "OverconstrainedError") return `No camera found on this device. ${other}`;
  if (name === "NotReadableError") return `Another app is using the camera. Close it, or ${instead}.`;
  return `The camera could not start. ${other}`;
}

/** Why there is no camera to ask for at all; "" when there is. */
export function noCamera(instead: string): string {
  if (typeof navigator.mediaDevices?.getUserMedia === "function") return "";
  const other = `${instead.charAt(0).toUpperCase()}${instead.slice(1)} instead.`;
  return window.isSecureContext ? `This browser cannot use the camera. ${other}` : `The camera works only on a secure (https) address. ${other}`;
}
