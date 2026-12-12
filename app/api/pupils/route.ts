import { NextResponse } from "next/server";
import { createDemoPupil, adminDb, getClassForPedagogue, newAccessCode, hashAccessCode } from "@/lib/server/repository";
import { requirePedagogue } from "@/lib/server/session";
import { parseJsonObjectBody } from "@/lib/server/request";

export async function POST(request: Request) {
  const role = await requirePedagogue();
  if (!role) return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  const body = await parseJsonObjectBody<{ firstName?: unknown; consentGiven?: unknown }>(request);
  if (!body) return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  const { firstName, consentGiven } = body;
  const cleanName = String(firstName ?? "").trim();
  if (!cleanName || cleanName.length > 50) return NextResponse.json({ error: "invalid_name" }, { status: 400 });
  if (role.demo) {
    const created = createDemoPupil(cleanName, Boolean(consentGiven));
    return NextResponse.json({ id: created.pupilId, firstName: cleanName, consentGiven: Boolean(consentGiven), code: created.code });
  }
  try {
    const classRow = await getClassForPedagogue(role.userId!);
    const code = newAccessCode();
    const { data, error } = await adminDb().from("pupils").insert({ class_id: classRow.id, first_name: cleanName, access_code_hash: hashAccessCode(code), consent_given: Boolean(consentGiven) }).select("id,first_name,consent_given").single();
    if (error) throw error;
    return NextResponse.json({ id: data.id, firstName: data.first_name, consentGiven: data.consent_given, code });
  } catch {
    return NextResponse.json({ error: "Could not add pupil." }, { status: 500 });
  }
}
