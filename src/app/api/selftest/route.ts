import { runScenarios } from "@/lib/scenarios";
import { json } from "@/lib/service";

/** GET /api/selftest — runs the business-rule scenarios on the server (no AI, no email). */
export async function GET() {
  const started = Date.now();
  const results = runScenarios();
  return json({ passed: results.filter((r) => r.passed).length, total: results.length, ms: Date.now() - started, results });
}
