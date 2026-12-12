import { NextResponse } from "next/server";
import { cloneDemoData, loadPedagogueData } from "@/lib/server/repository";
import { requirePedagogue } from "@/lib/server/session";

export async function GET() {
  const role = await requirePedagogue();
  if (!role) return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  try {
    const data = role.demo ? cloneDemoData() : await loadPedagogueData(role.userId!);
    return NextResponse.json({ ...data, pupils: data.pupils.map(({ accessCodeHash: _secret, ...pupil }) => pupil) });
  } catch {
    return NextResponse.json({ error: "Could not load class data." }, { status: 500 });
  }
}
