import { NextResponse } from "next/server";
import { z } from "zod";
import { sendBugReportToTelegram } from "@/lib/telegram";

const reportBugSchema = z.object({
  website: z.string().trim().max(100).default("Website"),
  reportType: z.string().trim().min(1, "Please select a report type.").max(100),
  affectedPage: z.string().trim().max(300).optional().default(""),
  subject: z.string().trim().min(1, "Please enter a subject.").max(200),
  description: z.string().trim().min(1, "Please describe the issue.").max(5000),
  email: z
    .string()
    .trim()
    .max(254)
    .refine(
      (val) => val === "" || z.string().email().safeParse(val).success,
      "Please enter a valid email address."
    )
    .optional()
    .default(""),
});

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid request payload." },
      { status: 400 }
    );
  }

  const parsed = reportBugSchema.safeParse(body);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0];
    return NextResponse.json(
      { error: firstIssue?.message || "Please check your report details." },
      { status: 400 }
    );
  }

  const reportId = `bug_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  const report = {
    id: reportId,
    ...parsed.data,
    submittedAt: new Date().toISOString(),
  };

  console.info("[bug-report]", JSON.stringify(report));

  const deliveredToTelegram = await sendBugReportToTelegram(report);

  const webhookUrl = process.env.BUG_REPORT_WEBHOOK_URL;
  if (webhookUrl) {
    try {
      await fetch(webhookUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(report),
        signal: AbortSignal.timeout(4000),
      });
    } catch (err) {
      console.error("[bug-report] Webhook delivery failed:", err);
    }
  }

  return NextResponse.json({
    success: true,
    reportId,
    deliveredToTelegram,
  });
}
