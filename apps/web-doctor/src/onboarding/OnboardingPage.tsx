import { useEffect, useRef } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { updateMyProfile } from "../api/client";
import { useAuth } from "../lib/auth";
import { useToast } from "../lib/toast";
import { AboutStep } from "./AboutStep";
import { needsOnboarding, STEPS } from "./model";
import { PrintStep } from "./PrintStep";
import { SectionsStep } from "./SectionsStep";
import { markShown } from "./shown";
import "./onboarding.css";

/**
 * First-login setup: the doctor and chamber, the print profile, then the
 * sections and the templates of their specialty. Every step saves on
 * "Continue", and any of it can be skipped. Opened again from My profile.
 */
export function OnboardingPage() {
  const { session, setSession } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const step = Math.min(STEPS.length, Math.max(1, Math.trunc(Number(params.get("step"))) || 1));
  const title = useRef<HTMLHeadingElement>(null);
  const doctorId = session?.doctor.id ?? "";
  const first = needsOnboarding(session?.user);

  useEffect(() => markShown(doctorId), [doctorId]);
  // A new step starts at its title, also for the keyboard and screen readers.
  useEffect(() => title.current?.focus(), [step]);

  const go = (n: number) => setParams({ step: String(n) });

  /** Leaves the setup. It must never keep a doctor from the editor, so a failed save only says so. */
  const leave = async () => {
    if (first) {
      try {
        setSession(await updateMyProfile({ onboarded: true }));
      } catch {
        toast("Could not save that the setup is done, so it opens again at your next login.", "err");
      }
    }
    navigate("/rx-editor", { replace: true });
  };

  if (!session) return null;
  return (
    <div className="ob">
      <header className="ob-head">
        <div>
          <h1 ref={title} tabIndex={-1}>
            {STEPS[step - 1]}
          </h1>
          <p className="muted">
            Step {step} of {STEPS.length}. You can change all of this later.
          </p>
        </div>
        <button type="button" className="btn btn-ghost" onClick={() => void leave()}>
          {first ? "Skip setup" : "Close"}
        </button>
      </header>
      <ol className="ob-steps">
        {STEPS.map((s, i) => (
          <li key={s} className={i + 1 === step ? "is-on" : i + 1 < step ? "is-done" : ""} aria-current={i + 1 === step ? "step" : undefined}>
            <span>{i + 1}</span>
            {s}
          </li>
        ))}
      </ol>
      {step === 1 && <AboutStep onNext={() => go(2)} />}
      {step === 2 && <PrintStep onBack={() => go(1)} onNext={() => go(3)} />}
      {step === 3 && <SectionsStep key={session.doctor.specialty} first={first} onBack={() => go(2)} onDone={leave} />}
    </div>
  );
}
