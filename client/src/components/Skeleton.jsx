import React from "react";

export function SkeletonBox({ width = "100%", height = 16, radius = 8, style = {} }) {
  return (
    <div
      className="skeleton-shimmer"
      style={{ width, height, borderRadius: radius, ...style }}
    />
  );
}

export function PostSkeleton() {
  return (
    <div style={{ background: "#121622", border: "1px solid #273044", borderRadius: 16, padding: 12, marginBottom: 14 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 12 }}>
        <SkeletonBox width={36} height={36} radius="50%" />
        <div style={{ flex: 1 }}>
          <SkeletonBox width="40%" height={12} style={{ marginBottom: 6 }} />
          <SkeletonBox width="25%" height={10} />
        </div>
      </div>
      <SkeletonBox width="100%" height={260} radius={12} />
    </div>
  );
}

export function ProfileSkeleton() {
  return (
    <div style={{ maxWidth: 680, margin: "0 auto", padding: "16px 14px" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 22, marginBottom: 18 }}>
        <SkeletonBox width={82} height={82} radius="50%" />
        <div style={{ flex: 1, display: "flex", justifyContent: "space-around" }}>
          <SkeletonBox width={48} height={32} />
          <SkeletonBox width={48} height={32} />
          <SkeletonBox width={48} height={32} />
        </div>
      </div>
      <SkeletonBox width="45%" height={14} style={{ marginBottom: 8 }} />
      <SkeletonBox width="70%" height={12} style={{ marginBottom: 18 }} />
      <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 2 }}>
        {Array.from({ length: 6 }).map((_, i) => (
          <SkeletonBox key={i} width="100%" height={120} radius={4} />
        ))}
      </div>
    </div>
  );
}
