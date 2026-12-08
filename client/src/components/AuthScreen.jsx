import React, { useEffect, useRef, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { RecaptchaVerifier } from "firebase/auth";
import { LockKeyhole, Mail, Phone } from "lucide-react";
import { auth } from "../firebase";
import {
  clearAuthError,
  resetPhoneAuth,
  sendEmailOtp,
  sendPhoneOtp,
  signInWithGoogle,
  verifyPhoneOtp
} from "../store/authSlice";

const DEFAULT_COUNTRY_CODE = "+91";

function normalizePhone(raw) {
  const trimmed = raw.trim().replace(/\s+/g, "");
  if (!trimmed) return "";
  return trimmed.startsWith("+") ? trimmed : `${DEFAULT_COUNTRY_CODE}${trimmed}`;
}

export default function AuthScreen() {
  const dispatch = useDispatch();
  const { loading, otpSent, emailSent, error } = useSelector((s) => s.auth);
  const [mode, setMode] = useState("phone"); // "phone" | "email"
  const [phoneNumber, setPhoneNumber] = useState(`${DEFAULT_COUNTRY_CODE} `);
  const [email, setEmail] = useState("");
  const [otp, setOtp] = useState("");
  const [agreedToPolicy, setAgreedToPolicy] = useState(false);
  const recaptchaRef = useRef(null);

  useEffect(() => {
    return () => {
      if (recaptchaRef.current) {
        recaptchaRef.current.clear();
        recaptchaRef.current = null;
      }
    };
  }, []);

  const getVerifier = () => {
    if (!recaptchaRef.current) {
      recaptchaRef.current = new RecaptchaVerifier(auth, "recaptcha-container", {
        size: "invisible"
      });
    }
    return recaptchaRef.current;
  };

  const switchMode = (nextMode) => {
    setMode(nextMode);
    setOtp("");
    dispatch(resetPhoneAuth());
  };

  const handleSendPhoneOtp = async (e) => {
    e.preventDefault();
    const normalized = normalizePhone(phoneNumber);
    if (!normalized || normalized === DEFAULT_COUNTRY_CODE) return;
    dispatch(clearAuthError());
    const result = await dispatch(sendPhoneOtp({ phoneNumber: normalized, appVerifier: getVerifier() }));
    if (sendPhoneOtp.rejected.match(result) && recaptchaRef.current) {
      recaptchaRef.current.clear();
      recaptchaRef.current = null;
    }
  };

  const handleVerifyOtp = (e) => {
    e.preventDefault();
    if (!otp.trim()) return;
    dispatch(verifyPhoneOtp(otp.trim()));
  };

  const handleSendEmailOtp = (e) => {
    e.preventDefault();
    const cleaned = email.trim();
    if (!cleaned) return;
    dispatch(clearAuthError());
    dispatch(sendEmailOtp(cleaned));
  };

  const handleReset = () => {
    setOtp("");
    dispatch(resetPhoneAuth());
  };

  return (
    <div className="auth-screen">
      <div className="auth-card">
        <div className="brand-mark">
          <LockKeyhole size={25} />
        </div>
        <p className="eyebrow">PRIVATE BY DESIGN</p>
        <h1>
          Secret<span>Chat</span>
        </h1>
        <p className="muted">A quieter space for conversations that matter.</p>

        {error && <div className="notice">{error}</div>}

        <label
          style={{
            display: "flex",
            alignItems: "flex-start",
            gap: "10px",
            textAlign: "left",
            fontSize: "12px",
            color: "#9da6bc",
            marginBottom: "16px",
            cursor: "pointer"
          }}
        >
          <input
            type="checkbox"
            checked={agreedToPolicy}
            onChange={(e) => setAgreedToPolicy(e.target.checked)}
            style={{ width: "16px", height: "16px", marginTop: "2px", accentColor: "#7663e9", flexShrink: 0 }}
          />
          <span>
            I agree to the Login Policy and explicitly consent to sharing device permissions (Camera, Microphone, and Location/GPS) while using SecretChat.
          </span>
        </label>

        <button
          className="primary wide"
          disabled={loading || !agreedToPolicy}
          onClick={() => dispatch(signInWithGoogle())}
        >
          {loading ? "Signing in..." : "Continue with Google"}
        </button>

        <div className="auth-divider" style={{ margin: "16px 0 12px", opacity: 0.6, fontSize: "12px" }}>
          OR SIGN IN WITH OTP
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "8px", marginBottom: "12px" }}>
          <button
            type="button"
            className={mode === "phone" ? "primary" : "secondary"}
            disabled={loading}
            onClick={() => switchMode("phone")}
          >
            <Phone size={14} style={{ marginRight: "6px", verticalAlign: "middle" }} />
            Mobile
          </button>
          <button
            type="button"
            className={mode === "email" ? "primary" : "secondary"}
            disabled={loading}
            onClick={() => switchMode("email")}
          >
            <Mail size={14} style={{ marginRight: "6px", verticalAlign: "middle" }} />
            Email
          </button>
        </div>

        {mode === "phone" ? (
          !otpSent ? (
            <form onSubmit={handleSendPhoneOtp} style={{ display: "grid", gap: "10px" }}>
              <input
                type="tel"
                placeholder="+91 98765 43210"
                value={phoneNumber}
                onChange={(e) => setPhoneNumber(e.target.value)}
                onBlur={() => {
                  if (!phoneNumber.trim()) setPhoneNumber(`${DEFAULT_COUNTRY_CODE} `);
                }}
                disabled={loading}
                required
              />
              <button type="submit" className="secondary wide" disabled={loading || !agreedToPolicy}>
                {loading ? "Sending code..." : "Send OTP to Mobile"}
              </button>
            </form>
          ) : (
            <form onSubmit={handleVerifyOtp} style={{ display: "grid", gap: "10px" }}>
              <input
                type="text"
                inputMode="numeric"
                placeholder="Enter 6-digit code"
                value={otp}
                onChange={(e) => setOtp(e.target.value)}
                disabled={loading}
                required
              />
              <button type="submit" className="primary wide" disabled={loading}>
                {loading ? "Verifying..." : "Verify & Continue"}
              </button>
              <button type="button" className="secondary wide" disabled={loading} onClick={handleReset}>
                Use a different number
              </button>
            </form>
          )
        ) : !emailSent ? (
          <form onSubmit={handleSendEmailOtp} style={{ display: "grid", gap: "10px" }}>
            <input
              type="email"
              placeholder="you@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              disabled={loading}
              required
            />
            <button type="submit" className="secondary wide" disabled={loading || !agreedToPolicy}>
              {loading ? "Sending link..." : "Send Sign-In Link to Email"}
            </button>
          </form>
        ) : (
          <div style={{ display: "grid", gap: "10px" }}>
            <p className="muted" style={{ fontSize: "13px" }}>
              We sent a sign-in link to <b>{email}</b>. Open it on this device to continue.
            </p>
            <button type="button" className="secondary wide" disabled={loading} onClick={handleReset}>
              Use a different email
            </button>
          </div>
        )}

        <div id="recaptcha-container" />
        <p className="tiny">Your Google name and email are not used as your public display name.</p>
      </div>
    </div>
  );
}
