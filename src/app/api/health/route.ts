import { aiEnabled, aiModel } from "@/lib/classifier";
import { configuredProvider } from "@/lib/email";
import { json, envConfig, liveProtected } from "@/lib/service";
import { storeKind } from "@/lib/store";
import { DEFAULT_CONFIG } from "@/lib/engine";

export async function GET() {
  const provider = configuredProvider();
  return json({
    ok: true,
    ai: { enabled: aiEnabled(), model: aiEnabled() ? aiModel() : null, fallback: "rule-based reader" },
    email: { provider, real: provider !== "simulated", redirect: Boolean(process.env.EMAIL_REDIRECT_TO) },
    store: storeKind(),
    live: {
      realEmail: liveProtected(),
      accessKeyRequired: liveProtected(),
      accessKeyConfigured: Boolean(process.env.LIVE_ACCESS_KEY),
      inboundSecretConfigured: Boolean(process.env.INBOUND_SECRET),
    },
    timers: { ...DEFAULT_CONFIG, ...envConfig() },
  });
}
