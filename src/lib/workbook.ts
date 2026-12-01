import * as XLSX from "xlsx";
import type { Creator, InvitationRow, ValidationIssue, WorkbookResult } from "./types";

export const CREATOR_COLUMNS = ["creator_id", "name", "email", "niche", "standard_fee", "max_fee"] as const;
export const INVITATION_COLUMNS = [
  "invite_id",
  "creator_id",
  "campaign",
  "deliverables",
  "post_deadline",
  "manager_email",
] as const;

const EMAIL_RE = /^[^\s@<>(),;:"]+@[^\s@<>(),;:"]+\.[^\s@<>(),;:"]{2,}$/;

export function isValidEmail(v: string): boolean {
  return EMAIL_RE.test(v.trim());
}

type RawRow = Record<string, unknown>;

export interface RawSheets {
  creators: { headers: string[]; rows: RawRow[] } | null;
  invitations: { headers: string[]; rows: RawRow[] } | null;
  sheetNames: string[];
}

const norm = (s: string) => s.trim().toLowerCase().replace(/[\s-]+/g, "_");

function cellToString(v: unknown): string {
  if (v === null || v === undefined) return "";
  if (v instanceof Date) {
    if (isNaN(v.getTime())) return "";
    // Excel dates come in as local-midnight Date objects; format without TZ shifts.
    const y = v.getFullYear();
    const m = String(v.getMonth() + 1).padStart(2, "0");
    const d = String(v.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }
  return String(v).trim();
}

function readSheet(ws: XLSX.WorkSheet): { headers: string[]; rows: RawRow[] } {
  const matrix = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, defval: null, raw: true, blankrows: true });
  if (matrix.length === 0) return { headers: [], rows: [] };
  const headers = (matrix[0] ?? []).map((h) => norm(cellToString(h)));
  const rows: RawRow[] = [];
  for (let i = 1; i < matrix.length; i++) {
    const r = matrix[i] ?? [];
    const obj: RawRow = { __row: i + 1 };
    headers.forEach((h, idx) => {
      if (h) obj[h] = r[idx] ?? null;
    });
    rows.push(obj);
  }
  return { headers, rows };
}

/** Parse an .xlsx/.xls/.csv buffer into raw sheet rows. Never throws on content problems. */
export function parseWorkbookBuffer(buf: ArrayBuffer | Uint8Array): RawSheets | { parseError: string } {
  let wb: XLSX.WorkBook;
  try {
    // cellDates stays off: SheetJS converts date serials to local-time Date objects, which shifts
    // dates by a day on servers east of UTC. Serials are converted explicitly in excelDate().
    wb = XLSX.read(buf instanceof Uint8Array ? buf : new Uint8Array(buf), { type: "array" });
  } catch (e) {
    return { parseError: `The file could not be read as an Excel workbook (${(e as Error).message}).` };
  }
  const find = (name: string) => wb.SheetNames.find((s) => norm(s) === name);
  const c = find("creators");
  const i = find("invitations");
  return {
    creators: c ? readSheet(wb.Sheets[c]) : null,
    invitations: i ? readSheet(wb.Sheets[i]) : null,
    sheetNames: wb.SheetNames,
  };
}

/** Excel stores dates as day serials. Convert one to YYYY-MM-DD with no time-zone math. */
export function excelDate(v: unknown): string {
  if (typeof v === "number" && v > 20000 && v < 80000) {
    const d = XLSX.SSF.parse_date_code(v);
    if (d && d.y) return `${d.y}-${String(d.m).padStart(2, "0")}-${String(d.d).padStart(2, "0")}`;
  }
  return cellToString(v);
}

function parseFee(v: unknown): number | null {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  const s = cellToString(v).replace(/[₹,\s]/g, "").replace(/^(rs\.?|inr)/i, "");
  if (!s || !/^\d+(\.\d+)?$/.test(s)) return null;
  return Number(s);
}

function isBlankRow(row: RawRow, cols: readonly string[]) {
  return cols.every((c) => cellToString(row[c]) === "");
}

/** Validate raw sheets (from Excel or JSON) against the Glowleaf template rules. */
export function validateSheets(sheets: RawSheets): WorkbookResult {
  const errors: ValidationIssue[] = [];
  const warnings: ValidationIssue[] = [];
  const creators: Creator[] = [];
  const invitations: InvitationRow[] = [];

  if (!sheets.creators) {
    errors.push({
      sheet: "Workbook",
      row: null,
      field: null,
      message: `Missing sheet "Creators". Sheets found: ${sheets.sheetNames.join(", ") || "none"}.`,
    });
  }
  if (!sheets.invitations) {
    errors.push({
      sheet: "Workbook",
      row: null,
      field: null,
      message: `Missing sheet "Invitations". Sheets found: ${sheets.sheetNames.join(", ") || "none"}.`,
    });
  }

  // ---- Creators ----
  const creatorIds = new Map<string, number>();
  if (sheets.creators) {
    const missing = CREATOR_COLUMNS.filter((c) => !sheets.creators!.headers.includes(c));
    if (missing.length) {
      errors.push({
        sheet: "Creators",
        row: 1,
        field: missing.join(", "),
        message: `Creators sheet is missing required column(s): ${missing.join(", ")}.`,
      });
    } else {
      const emails = new Map<string, string>();
      for (const row of sheets.creators.rows) {
        if (isBlankRow(row, CREATOR_COLUMNS)) continue;
        const r = row.__row as number;
        const get = (k: string) => cellToString(row[k]);
        let rowOk = true;
        for (const col of ["creator_id", "name", "email", "niche"]) {
          if (!get(col)) {
            rowOk = false;
            errors.push({
              sheet: "Creators",
              row: r,
              field: col,
              message: col === "email" ? `Creator ${get("creator_id") || `on row ${r}`} has no email address.` : `Required field "${col}" is empty.`,
            });
          }
        }
        const id = get("creator_id");
        const email = get("email");
        if (email && !isValidEmail(email)) {
          rowOk = false;
          errors.push({ sheet: "Creators", row: r, field: "email", message: `Creator ${id || `on row ${r}`} has an invalid email "${email}".` });
        }
        const std = parseFee(row.standard_fee);
        const max = parseFee(row.max_fee);
        if (cellToString(row.standard_fee) === "") {
          rowOk = false;
          errors.push({ sheet: "Creators", row: r, field: "standard_fee", message: `Required field "standard_fee" is empty.` });
        } else if (std === null || std <= 0) {
          rowOk = false;
          errors.push({ sheet: "Creators", row: r, field: "standard_fee", message: `standard_fee "${cellToString(row.standard_fee)}" is not a valid positive amount.` });
        }
        if (cellToString(row.max_fee) === "") {
          rowOk = false;
          errors.push({ sheet: "Creators", row: r, field: "max_fee", message: `Required field "max_fee" is empty.` });
        } else if (max === null || max <= 0) {
          rowOk = false;
          errors.push({ sheet: "Creators", row: r, field: "max_fee", message: `max_fee "${cellToString(row.max_fee)}" is not a valid positive amount.` });
        }
        if (std !== null && max !== null && std > 0 && max > 0 && max < std) {
          rowOk = false;
          errors.push({ sheet: "Creators", row: r, field: "max_fee", message: `max_fee (${max}) is lower than standard_fee (${std}) for creator ${id}.` });
        }
        if (id) {
          if (creatorIds.has(id)) {
            rowOk = false;
            errors.push({ sheet: "Creators", row: r, field: "creator_id", message: `Duplicate creator_id "${id}" (also on row ${creatorIds.get(id)}).` });
          } else creatorIds.set(id, r);
        }
        if (email && isValidEmail(email)) {
          const lower = email.toLowerCase();
          if (emails.has(lower) && emails.get(lower) !== id) {
            warnings.push({ sheet: "Creators", row: r, field: "email", message: `Email ${email} is shared with creator ${emails.get(lower)}.` });
          } else emails.set(lower, id);
        }
        if (rowOk) {
          creators.push({
            creator_id: id,
            name: get("name"),
            email,
            niche: get("niche"),
            standard_fee: Math.round(std! * 100) / 100,
            max_fee: Math.round(max! * 100) / 100,
          });
        }
      }
      if (creatorIds.size === 0) {
        errors.push({ sheet: "Creators", row: null, field: null, message: "Creators sheet has no creator rows." });
      }
    }
  }

  // ---- Invitations ----
  if (sheets.invitations) {
    const missing = INVITATION_COLUMNS.filter((c) => !sheets.invitations!.headers.includes(c));
    if (missing.length) {
      errors.push({
        sheet: "Invitations",
        row: 1,
        field: missing.join(", "),
        message: `Invitations sheet is missing required column(s): ${missing.join(", ")}.`,
      });
    } else {
      const inviteIds = new Map<string, number>();
      const creatorCampaign = new Map<string, string>();
      let count = 0;
      for (const row of sheets.invitations.rows) {
        if (isBlankRow(row, INVITATION_COLUMNS)) continue;
        count++;
        const r = row.__row as number;
        const get = (k: string) => cellToString(row[k]);
        let rowOk = true;
        for (const col of INVITATION_COLUMNS) {
          if (!get(col)) {
            rowOk = false;
            errors.push({
              sheet: "Invitations",
              row: r,
              field: col,
              message:
                col === "manager_email"
                  ? `Invitation ${get("invite_id") || `on row ${r}`} has no manager email.`
                  : `Required field "${col}" is empty${get("invite_id") ? ` for ${get("invite_id")}` : ""}.`,
            });
          }
        }
        const inv = get("invite_id");
        const cid = get("creator_id");
        const mgr = get("manager_email");
        if (mgr && !isValidEmail(mgr)) {
          rowOk = false;
          errors.push({ sheet: "Invitations", row: r, field: "manager_email", message: `Invitation ${inv} has an invalid manager email "${mgr}".` });
        }
        if (inv && !/^[A-Za-z0-9][A-Za-z0-9_\-]*$/.test(inv)) {
          rowOk = false;
          errors.push({ sheet: "Invitations", row: r, field: "invite_id", message: `invite_id "${inv}" may only contain letters, digits, "-" and "_".` });
        }
        if (inv) {
          if (inviteIds.has(inv)) {
            rowOk = false;
            errors.push({ sheet: "Invitations", row: r, field: "invite_id", message: `Duplicate invite_id "${inv}" (also on row ${inviteIds.get(inv)}).` });
          } else inviteIds.set(inv, r);
        }
        if (cid && sheets.creators && creatorIds.size > 0 && !creatorIds.has(cid)) {
          rowOk = false;
          errors.push({ sheet: "Invitations", row: r, field: "creator_id", message: `Invitation ${inv} references creator "${cid}", who is not on the Creators sheet.` });
        }
        const campaign = get("campaign");
        if (cid && campaign) {
          const key = `${cid}::${campaign.toLowerCase()}`;
          if (creatorCampaign.has(key)) {
            rowOk = false;
            errors.push({
              sheet: "Invitations",
              row: r,
              field: "creator_id",
              message: `Creator ${cid} is invited twice to "${campaign}" (${creatorCampaign.get(key)} and ${inv}). Remove the duplicate so the creator is not emailed twice.`,
            });
          } else creatorCampaign.set(key, inv);
        }
        const deadline = excelDate(row.post_deadline);
        if (deadline && /^\d{4}-\d{2}-\d{2}$/.test(deadline) && isNaN(Date.parse(deadline))) {
          rowOk = false;
          errors.push({ sheet: "Invitations", row: r, field: "post_deadline", message: `post_deadline "${deadline}" is not a real date.` });
        }
        if (rowOk) {
          invitations.push({
            invite_id: inv,
            creator_id: cid,
            campaign,
            deliverables: get("deliverables"),
            post_deadline: deadline,
            manager_email: mgr,
          });
        }
      }
      if (count === 0) {
        errors.push({ sheet: "Invitations", row: null, field: null, message: "Invitations sheet has no invitation rows." });
      }
    }
  }

  const ok = errors.length === 0;
  return { ok, errors, warnings, creators: ok ? creators : [], invitations: ok ? invitations : [] };
}

export function validateWorkbookBuffer(buf: ArrayBuffer | Uint8Array): WorkbookResult {
  const parsed = parseWorkbookBuffer(buf);
  if ("parseError" in parsed) {
    return { ok: false, errors: [{ sheet: "Workbook", row: null, field: null, message: parsed.parseError }], warnings: [], creators: [], invitations: [] };
  }
  return validateSheets(parsed);
}

/** Validate JSON input shaped like the two sheets: { Creators: [...], Invitations: [...] }. */
export function validateJsonWorkbook(input: unknown): WorkbookResult {
  const obj = (input ?? {}) as Record<string, unknown>;
  const pick = (name: string) => {
    const key = Object.keys(obj).find((k) => norm(k) === name);
    const rows = key ? obj[key] : undefined;
    if (!Array.isArray(rows)) return null;
    const normalized: RawRow[] = rows.map((r, idx) => {
      const o: RawRow = { __row: idx + 2 };
      for (const [k, v] of Object.entries((r ?? {}) as RawRow)) o[norm(k)] = v;
      return o;
    });
    const headers = Array.from(new Set(normalized.flatMap((r) => Object.keys(r).filter((k) => k !== "__row"))));
    // When rows are empty there are no headers to inspect; treat the template columns as present.
    return { headers: normalized.length ? headers : [...(name === "creators" ? CREATOR_COLUMNS : INVITATION_COLUMNS)], rows: normalized };
  };
  return validateSheets({
    creators: pick("creators"),
    invitations: pick("invitations"),
    sheetNames: Object.keys(obj),
  });
}

/** Build an .xlsx buffer in the exact template layout. */
export function buildWorkbook(creators: Creator[], invitations: InvitationRow[]): Uint8Array {
  const wb = XLSX.utils.book_new();
  const cws = XLSX.utils.json_to_sheet(creators, { header: [...CREATOR_COLUMNS] });
  const iws = XLSX.utils.json_to_sheet(invitations, { header: [...INVITATION_COLUMNS] });
  XLSX.utils.book_append_sheet(wb, cws, "Creators");
  XLSX.utils.book_append_sheet(wb, iws, "Invitations");
  return XLSX.write(wb, { type: "array", bookType: "xlsx" }) as Uint8Array;
}
