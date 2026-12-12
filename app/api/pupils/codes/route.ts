import { NextResponse } from "next/server";
import { adminDb, cloneDemoData, getClassForPedagogue, getDemoStore, rotatePupilCodes } from "@/lib/server/repository";
import { requirePedagogue } from "@/lib/server/session";

export async function POST() {
  const role = await requirePedagogue();
  if (!role) return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  try {
    if (role.demo) {
      const store = getDemoStore();
      const data = cloneDemoData();
      return NextResponse.json({ classCode: data.class.code, pupils: data.pupils.map((pupil) => ({ firstName: pupil.firstName, code: store.codes.get(pupil.id), consentGiven: pupil.consentGiven })) });
    }
    const classRow = await getClassForPedagogue(role.userId!);
    const pupils = await rotatePupilCodes(classRow.id);
    return NextResponse.json({ classCode: classRow.class_code, pupils });
  } catch {
    return NextResponse.json({ error: "Could not prepare access codes." }, { status: 500 });
  }
}
