export interface BugReportPayload {
  id: string;
  website: string;
  reportType: string;
  affectedPage: string;
  subject: string;
  description: string;
  email: string;
  submittedAt: string;
}

let cachedDiscoveredChatId: string | null = null;

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function truncate(value: string, maxLength: number): string {
  if (value.length <= maxLength) return value;
  return `${value.slice(0, maxLength - 3)}...`;
}

export function formatBugReportHtml(report: BugReportPayload): string {
  const affectedPageLine = report.affectedPage
    ? `<code>${escapeHtml(truncate(report.affectedPage, 250))}</code>`
    : "<i>Not specified</i>";

  const emailLine = report.email
    ? `<code>${escapeHtml(report.email)}</code>`
    : "<i>Not provided</i>";

  const formattedTime = new Date(report.submittedAt).toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    dateStyle: "medium",
    timeStyle: "short",
  });

  const safeSubject = escapeHtml(truncate(report.subject, 200));
  const safeDescription = escapeHtml(truncate(report.description, 2600));

  return [
    `🐞 <b>New Bug Report — Alteriq</b>`,
    ``,
    `<b>Report ID:</b> <code>${escapeHtml(report.id)}</code>`,
    `<b>Source:</b> ${escapeHtml(report.website || "Website")}`,
    `<b>Report Type:</b> ${escapeHtml(report.reportType)}`,
    `<b>Affected Page:</b> ${affectedPageLine}`,
    `<b>Contact Email:</b> ${emailLine}`,
    `<b>Submitted:</b> ${escapeHtml(formattedTime)} IST`,
    ``,
    `<b>Subject</b>`,
    safeSubject,
    ``,
    `<b>Description</b>`,
    `<blockquote>${safeDescription}</blockquote>`,
  ].join("\n");
}

async function resolveGroupChatId(botToken: string): Promise<string | null> {
  const envChatId = process.env.TELEGRAM_CHAT_ID?.trim();
  if (envChatId) return envChatId;
  if (cachedDiscoveredChatId) return cachedDiscoveredChatId;

  try {
    const allowed = encodeURIComponent(
      JSON.stringify(["message", "my_chat_member", "channel_post"])
    );
    const res = await fetch(
      `https://api.telegram.org/bot${botToken}/getUpdates?allowed_updates=${allowed}`,
      { signal: AbortSignal.timeout(4000) }
    );
    if (!res.ok) return null;

    const data = (await res.json()) as {
      ok?: boolean;
      result?: Array<{
        message?: { chat?: { id?: number; type?: string } };
        my_chat_member?: { chat?: { id?: number; type?: string } };
        channel_post?: { chat?: { id?: number; type?: string } };
      }>;
    };

    const updates = data.result ?? [];
    for (let i = updates.length - 1; i >= 0; i--) {
      const chat =
        updates[i].my_chat_member?.chat ??
        updates[i].message?.chat ??
        updates[i].channel_post?.chat;
      if (
        chat?.id &&
        (chat.type === "group" || chat.type === "supergroup" || chat.type === "channel")
      ) {
        cachedDiscoveredChatId = String(chat.id);
        return cachedDiscoveredChatId;
      }
    }
  } catch (err) {
    console.error("[telegram] Failed to discover chat ID:", err);
  }

  return null;
}

export async function sendBugReportToTelegram(
  report: BugReportPayload
): Promise<boolean> {
  const botToken = process.env.TELEGRAM_BOT_TOKEN?.trim();
  if (!botToken) {
    console.warn("[telegram] TELEGRAM_BOT_TOKEN is not configured.");
    return false;
  }

  const chatId = await resolveGroupChatId(botToken);
  if (!chatId) {
    console.warn(
      "[telegram] TELEGRAM_CHAT_ID is not set and no group chat was found in getUpdates. Add @AlteriqBugBot to your group and send a message."
    );
    return false;
  }

  const text = formatBugReportHtml(report);

  try {
    const res = await fetch(
      `https://api.telegram.org/bot${botToken}/sendMessage`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          chat_id: chatId,
          text,
          parse_mode: "HTML",
          disable_web_page_preview: true,
        }),
        signal: AbortSignal.timeout(5000),
      }
    );

    if (!res.ok) {
      const errorText = await res.text().catch(() => "");
      console.error(
        `[telegram] sendMessage failed (${res.status}): ${errorText}`
      );
      return false;
    }

    return true;
  } catch (err) {
    console.error("[telegram] sendMessage error:", err);
    return false;
  }
}
