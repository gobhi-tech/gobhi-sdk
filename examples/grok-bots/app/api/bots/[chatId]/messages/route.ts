import { checkRate, cleanEndUserId, fail, gobhiClient } from "@/lib/server";

export const maxDuration = 30;

/** Load a bot's saved conversation so a reload picks up where it left off. */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ chatId: string }> },
) {
  try {
    checkRate(request);
    const { chatId } = await params;
    const endUserId = cleanEndUserId(
      new URL(request.url).searchParams.get("endUserId"),
    );
    const { gobhi } = gobhiClient();
    const { chat } = await gobhi.getChat({ chatId, signal: request.signal });
    if (chat.end_user_id !== endUserId) {
      return Response.json({ error: "Not your bot." }, { status: 403 });
    }
    const { messages } = await gobhi.listMessages({
      chatId,
      limit: 100,
      order: "asc",
      signal: request.signal,
    });
    return Response.json({
      messages: messages.map((message) => ({
        id: message.id,
        role: message.role,
        text: message.content,
      })),
    });
  } catch (error) {
    return fail(error);
  }
}
