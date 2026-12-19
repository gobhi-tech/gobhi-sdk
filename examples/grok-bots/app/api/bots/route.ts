import { parseBot } from "@/lib/bots";
import {
  checkRate,
  cleanChatId,
  cleanEndUserId,
  fail,
  gobhiClient,
} from "@/lib/server";

export const maxDuration = 30;

async function readJson(request: Request): Promise<Record<string, unknown>> {
  try {
    const body: unknown = await request.json();
    if (body && typeof body === "object" && !Array.isArray(body)) {
      return body as Record<string, unknown>;
    }
  } catch {
    // fall through
  }
  return {};
}

/** Create a bot. One bot is one empty Gobhi chat titled with the bot name. */
export async function POST(request: Request) {
  try {
    checkRate(request);
    const body = await readJson(request);
    const bot = parseBot(body.bot);
    const endUserId = cleanEndUserId(body.endUserId);
    const { gobhi, agent } = gobhiClient();
    const { chat } = await gobhi.createChat({
      agent,
      endUserId,
      title: bot.name,
      signal: request.signal,
    });
    return Response.json({ chatId: chat.id });
  } catch (error) {
    return fail(error);
  }
}

/** Delete a bot by archiving its chat. Only the chat's own end user can do it. */
export async function DELETE(request: Request) {
  try {
    checkRate(request);
    const body = await readJson(request);
    const chatId = cleanChatId(body.chatId);
    const endUserId = cleanEndUserId(body.endUserId);
    if (!chatId)
      return Response.json({ error: "chatId is required." }, { status: 400 });
    const { gobhi } = gobhiClient();
    const { chat } = await gobhi.getChat({ chatId, signal: request.signal });
    if (chat.end_user_id !== endUserId) {
      return Response.json({ error: "Not your bot." }, { status: 403 });
    }
    await gobhi.archiveChat(chatId, { signal: request.signal });
    return Response.json({ ok: true });
  } catch (error) {
    return fail(error);
  }
}
