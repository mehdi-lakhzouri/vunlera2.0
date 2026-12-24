import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /** Pages that became a tab of another one. Their old addresses still work. */
  redirects: async () => [
    { source: "/zap-rules", destination: "/zap?tab=rules", permanent: false },
    {
      source: "/active-scan-policies",
      destination: "/zap?tab=policies",
      permanent: false,
    },
    {
      source: "/admin/invitations",
      destination: "/admin/users?tab=invitations",
      permanent: false,
    },
  ],
};

export default nextConfig;
