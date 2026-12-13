import { NextResponse } from "next/server";
import { top, persistent } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json({ top: await top(10), persistent });
}
