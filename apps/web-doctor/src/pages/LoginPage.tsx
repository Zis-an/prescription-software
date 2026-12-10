import { useEffect, useState, type FormEvent } from "react";
import { Navigate } from "react-router-dom";
import * as api from "../api/client";
import { PharmaSpotlight } from "../components/PharmaSpotlight";
import { useAuth } from "../lib/auth";
import {
  isDeviceTrusted,
  loadLoginRemember,
  saveLoginRemember,
  trustDeviceForDays,
} from "../lib/loginRemember";
import { loadOrgPublic, subscribeOrgPublic } from "../lib/orgControls";
import { useToast } from "../lib/toast";

const SEED_PHONE = "+8801711000000";
const SEED_BMDC = "A-54321";

export function LoginPage() {
  const { session, loading, setSession } = useAuth();
  const { toast } = useToast();
  const remembered = loadLoginRemember();
  const trusted = isDeviceTrusted(remembered);
  const [phone, setPhone] = useState(remembered?.phone || SEED_PHONE);
  const [bmdc, setBmdc] = useState(remembered?.bmdc || SEED_BMDC);
  const [otp, setOtp] = useState(trusted ? "" : "123456");
  const [password, setPassword] = useState("");
  const [remember, setRemember] = useState(remembered?.remember === true || trusted);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [otpBusy, setOtpBusy] = useState(false);
  const [modeLabel, setModeLabel] = useState("…");
  const [orgReady, setOrgReady] = useState(0);

  useEffect(() => {
    api
      .authStatus()
      .then((st) => {
        setModeLabel(`OTP ${st.otp?.mode || "?"} · BMDC ${st.bmdc?.mode || "?"}`);
      })
      .catch(() => setModeLabel("API offline"));
  }, []);

  useEffect(() => {
    void loadOrgPublic().then(() => setOrgReady((n) => n + 1));
    return subscribeOrgPublic(() => setOrgReady((n) => n + 1));
  }, []);

  if (!loading && session) {
    return <Navigate to="/workbench" replace />;
  }

  async function onSendOtp() {
    setError("");
    setOtpBusy(true);
    try {
      const res = await api.requestOtp(phone.trim());
      const via = (res.channels || ["sms"]).join("+");
      const hint = res.dryRun
        ? `OTP dry-run via ${via}${res.demoHint ? " · " + res.demoHint : ""}`
        : `OTP sent via ${via}${res.email ? " incl. email" : ""} · ${res.expiresInSec}s`;
      toast(hint, "ok");
      setOtp("");
    } catch (ex) {
      const msg = ex instanceof Error ? ex.message : "OTP request failed";
      setError(msg);
      toast(msg, "err");
    } finally {
      setOtpBusy(false);
    }
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      const usePassword = Boolean(password.trim());
      if (!usePassword) {
        const pre = await api.verifyBmdc(bmdc.trim(), phone.trim()).catch(() => null);
        if (pre && pre.ok === false) {
          throw new Error(pre.reason || "BMDC check failed");
        }
      }
      const next = await api.login({
        phone: phone.trim(),
        bmdc: bmdc.trim(),
        ...(usePassword
          ? { password: password.trim() }
          : { otp: otp.trim() }),
      });
      setSession(next);
      if (remember) {
        saveLoginRemember({
          phone: phone.trim(),
          bmdc: bmdc.trim(),
          remember: true,
          // OTP success (or already trusted password unlock) extends trust window.
          trustedUntil: usePassword
            ? remembered?.trustedUntil && isDeviceTrusted(remembered)
              ? remembered.trustedUntil
              : trustDeviceForDays(30)
            : trustDeviceForDays(30),
        });
      } else {
        saveLoginRemember({ phone: "", bmdc: "", remember: false });
      }
      toast(
        usePassword
          ? `Signed in as ${next.doctor.name}`
          : `Signed in as ${next.doctor.name}${remember ? " · this PC remembered" : ""}`,
        "ok"
      );
    } catch (ex) {
      const msg = ex instanceof Error ? ex.message : "Sign-in failed";
      setError(msg);
      toast(msg, "err");
    } finally {
      setBusy(false);
    }
  }

  const passwordUnlock = trusted && remember;

  return (
    <div className="login-page">
      <section className="login-hero" aria-label="Product introduction">
        <div>
          <div className="brand">
            <div className="brand-mark">
              <img src={`${import.meta.env.BASE_URL}logo.svg`} alt="" width={44} height={44} />
            </div>
            <div className="brand-text">
              <strong>Clinical OS</strong>
              <span>Bangladesh · Clinical Practice Platform</span>
            </div>
          </div>
          <h1>One doctor. One record. Every chamber.</h1>
          <p>
            React/Vite doctor shell with the same JWT + BM&amp;DC OTP path as the HTML prototype.
            Electron keeps the IPC bridge via <code>window.clinicalOSDesktop</code>.
          </p>
          <div className="hero-badges">
            <span className="hero-badge">ISO-aligned access control</span>
            <span className="hero-badge">HL7 FHIR-ready model</span>
            <span className="hero-badge">Offline-first host</span>
            <span className="hero-badge">DGHS drug KB</span>
          </div>
        </div>
        <p className="compliance-note">
          Assistive clinical software only. Final prescribing authority remains with the registered
          medical practitioner. Demo environment — seed accounts talk to the shared PostgreSQL API.
        </p>
      </section>

      <section className="login-panel">
        <form className="login-card" onSubmit={onSubmit} autoComplete="on">
          <h2>Doctor sign-in</h2>
          <p className="lede">
            JWT login with BM&amp;DC check + SMS/email OTP. Demo mode still accepts <kbd>123456</kbd>.
            {passwordUnlock ? (
              <>
                {" "}
                This PC is trusted — you can unlock with your password instead of a new OTP.
              </>
            ) : null}
          </p>
          <div className="stack">
            <label className="field">
              <span>Mobile number</span>
              <input
                type="tel"
                inputMode="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                required
              />
            </label>
            <label className="field">
              <span>BM&amp;DC registration</span>
              <input value={bmdc} onChange={(e) => setBmdc(e.target.value)} required />
            </label>
            <label className="field">
              <span>One-time password</span>
              <input
                type="text"
                inputMode="numeric"
                maxLength={6}
                value={otp}
                onChange={(e) => setOtp(e.target.value)}
                required={!password.trim()}
                disabled={Boolean(password.trim())}
              />
            </label>
            {passwordUnlock ? (
              <label className="field">
                <span>Password (trusted PC unlock)</span>
                <input
                  type="password"
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Unlock without waiting for OTP"
                />
              </label>
            ) : null}
            <label className="field field-check">
              <span>This PC</span>
              <span className="field-check-control">
                <input
                  type="checkbox"
                  checked={remember}
                  onChange={(e) => setRemember(e.target.checked)}
                />
                <span className="field-check-caption">
                  Remember phone &amp; BMDC (after OTP, password unlock for 30 days)
                </span>
              </span>
            </label>
            <button
              className="btn btn-secondary btn-block"
              type="button"
              disabled={otpBusy || Boolean(password.trim())}
              onClick={() => void onSendOtp()}
            >
              {otpBusy ? "Sending…" : "Send OTP"}
            </button>
            <button className="btn btn-block" type="submit" disabled={busy}>
              {busy ? "Signing in…" : "Continue to workbench"}
            </button>
          </div>
          <p className="muted small" style={{ margin: "16px 0 0" }}>
            Seed: <kbd>+8801711000000</kbd> · BMDC <kbd>A-54321</kbd> · demo OTP <kbd>123456</kbd> ·
            API {api.apiBase()} · auth {modeLabel}
          </p>
          {error ? (
            <p className="error small" style={{ margin: "8px 0 0" }}>
              {error}
            </p>
          ) : null}
          <p className="muted small" style={{ margin: "12px 0 0" }}>
            Full offline demo + Phase A–D speed UI still lives in the HTML prototype until the React
            port is complete.
          </p>
        </form>
        {/* orgReady forces re-render after /org/public loads sponsor config */}
        <div key={orgReady} className="login-sponsor">
          <PharmaSpotlight variant="login" />
        </div>
      </section>
    </div>
  );
}
