import { handleError, json, validateFromRequest } from "@/lib/service";

/** Validate a workbook without creating a campaign or sending anything. */
export async function POST(req: Request) {
  try {
    return json(await validateFromRequest(req));
  } catch (e) {
    return handleError(e);
  }
}
