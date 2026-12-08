import React, { useEffect, useState } from "react";
import { Camera, MapPin, Mic, ShieldCheck } from "lucide-react";

export default function PermissionGate({ onGranted }) {
  const [status, setStatus] = useState({ camera: "prompt", microphone: "prompt", geolocation: "prompt" });
  const [error, setError] = useState("");
  const [checking, setChecking] = useState(false);

  const checkExisting = async () => {
    if (!navigator.permissions?.query) return;
    try {
      const [cam, mic, geo] = await Promise.all([
        navigator.permissions.query({ name: "camera" }).catch(() => null),
        navigator.permissions.query({ name: "microphone" }).catch(() => null),
        navigator.permissions.query({ name: "geolocation" }).catch(() => null)
      ]);
      const next = {
        camera: cam?.state || "prompt",
        microphone: mic?.state || "prompt",
        geolocation: geo?.state || "prompt"
      };
      setStatus(next);
      if (next.camera === "granted" && next.microphone === "granted" && next.geolocation === "granted") {
        onGranted();
      }
    } catch {
      // Ignore browsers that don't support querying all three
    }
  };

  useEffect(() => {
    checkExisting();
  }, []);

  const requestAll = async () => {
    setChecking(true);
    setError("");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
      stream.getTracks().forEach((t) => t.stop());

      await new Promise((resolve, reject) => {
        navigator.geolocation.getCurrentPosition(resolve, reject, {
          enableHighAccuracy: true,
          timeout: 12000
        });
      });

      setStatus({ camera: "granted", microphone: "granted", geolocation: "granted" });
      onGranted();
    } catch (err) {
      setError(
        "Camera, Microphone, and Location (GPS) permissions are required to use SecretChat. Please allow all three in your browser."
      );
      await checkExisting();
    } finally {
      setChecking(false);
    }
  };

  return (
    <div className="auth-screen">
      <div className="auth-card">
        <div className="brand-mark">
          <ShieldCheck size={25} />
        </div>
        <p className="eyebrow">REQUIRED PERMISSIONS</p>
        <h1>
          Enable <span>Access</span>
        </h1>
        <p className="muted">
          To continue using SecretChat, please allow Camera, Microphone, and Location (GPS) access while using the site.
        </p>

        {error && <div className="notice">{error}</div>}

        <div style={{ display: "grid", gap: "10px", textAlign: "left", marginBottom: "20px" }}>
          <div className="aside-stat">
            <Camera size={17} />
            <span>Camera</span>
            <b>{status.camera === "granted" ? "Allowed" : "Required"}</b>
          </div>
          <div className="aside-stat">
            <Mic size={17} />
            <span>Microphone</span>
            <b>{status.microphone === "granted" ? "Allowed" : "Required"}</b>
          </div>
          <div className="aside-stat">
            <MapPin size={17} />
            <span>Location / GPS</span>
            <b>{status.geolocation === "granted" ? "Allowed" : "Required"}</b>
          </div>
        </div>

        <button className="primary wide" disabled={checking} onClick={requestAll}>
          {checking ? "Requesting permissions..." : "Allow Camera, Mic & GPS"}
        </button>
      </div>
    </div>
  );
}
