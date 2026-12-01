import { SAMPLE_CREATORS, SAMPLE_INVITATIONS } from "@/lib/sample";
import { buildWorkbook } from "@/lib/workbook";

/** GET /api/sample-workbook?variant=sample|template|invalid — download a workbook in the template layout. */
export async function GET(req: Request) {
  const variant = new URL(req.url).searchParams.get("variant") || "sample";
  let buf: Uint8Array;
  if (variant === "template") {
    buf = buildWorkbook([SAMPLE_CREATORS[0]], [SAMPLE_INVITATIONS[0]]);
  } else if (variant === "invalid") {
    const creators = SAMPLE_CREATORS.slice(0, 4).map((c, i) => (i === 1 ? { ...c, email: "" } : i === 2 ? { ...c, max_fee: c.standard_fee - 1000 } : c));
    const invs = SAMPLE_INVITATIONS.slice(0, 4).map((r, i) => (i === 0 ? { ...r, manager_email: "" } : i === 3 ? { ...r, creator_id: "C404" } : r));
    buf = buildWorkbook(creators, invs);
  } else {
    buf = buildWorkbook(SAMPLE_CREATORS, SAMPLE_INVITATIONS);
  }
  return new Response(Buffer.from(buf), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="glowleaf-${variant}.xlsx"`,
    },
  });
}
