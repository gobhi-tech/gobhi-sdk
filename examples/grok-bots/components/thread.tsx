"use client";

import * as React from "react";
import { useChat } from "@ai-sdk/react";
import type { DynamicToolUIPart, UIMessage } from "ai";
import {
  ArrowUpIcon,
  CheckIcon,
  CircleCheckIcon,
  CopyIcon,
  LoaderCircleIcon,
  MessageCircleDashedIcon,
  SquareIcon,
  WrenchIcon,
} from "lucide-react";

import { BotFace, type Mood } from "@/components/bot-face";
import { Markdown } from "@/components/markdown";
import { GROK_MODELS, type StoredBot } from "@/lib/bots";
import { endUserId } from "@/lib/bot-store";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Bubble, BubbleContent } from "@/components/ui/bubble";
import { Button } from "@/components/ui/button";
import { CodeBlock, CodeBlockContent } from "@/components/ui/code-block";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupTextarea,
} from "@/components/ui/input-group";
import { Message, MessageContent } from "@/components/ui/message";
import {
  MessageScroller,
  MessageScrollerButton,
  MessageScrollerContent,
  MessageScrollerItem,
  MessageScrollerProvider,
  MessageScrollerViewport,
} from "@/components/ui/message-scroller";
import {
  Trace,
  TraceCollapsible,
  TraceCollapsibleContent,
  TraceCollapsibleTrigger,
  TraceIcon,
  TraceLine,
  TraceTitle,
} from "@/components/ui/trace";

type GobhiMetadata = {
  chatId?: string;
  runId?: string;
};

type GobhiMessage = UIMessage<GobhiMetadata>;

const SUGGESTIONS = [
  "Introduce yourself in two sentences.",
  "What can you help me with?",
  "Give me a quick plan for today.",
];

function messageText(message: GobhiMessage) {
  return message.parts
    .filter(
      (part): part is { type: "text"; text: string } => part.type === "text",
    )
    .map((part) => part.text)
    .join("");
}

function hasVisibleContent(message: GobhiMessage) {
  return message.parts.some(
    (part) =>
      (part.type === "text" && part.text.trim().length > 0) ||
      part.type === "dynamic-tool",
  );
}

type Block =
  | { kind: "text"; text: string }
  | { kind: "tools"; parts: DynamicToolUIPart[] };

function blocksFor(message: GobhiMessage): Block[] {
  const blocks: Block[] = [];
  for (const part of message.parts) {
    if (part.type === "text") {
      if (!part.text) continue;
      const last = blocks.at(-1);
      if (last?.kind === "text") last.text += part.text;
      else blocks.push({ kind: "text", text: part.text });
      continue;
    }
    if (part.type === "dynamic-tool") {
      const last = blocks.at(-1);
      if (last?.kind === "tools") last.parts.push(part);
      else blocks.push({ kind: "tools", parts: [part] });
    }
  }
  return blocks;
}

function toolTitle(part: DynamicToolUIPart, running: boolean) {
  const failed = part.state === "output-error";
  const verb = failed ? "Failed" : running ? "Running" : "Ran";
  return `${verb} ${part.toolName}`;
}

function ToolRow({
  part,
  streaming,
}: {
  part: DynamicToolUIPart;
  streaming: boolean;
}) {
  const running =
    streaming &&
    part.state !== "output-available" &&
    part.state !== "output-error";
  const failed = part.state === "output-error";
  const input =
    part.input === undefined ? "" : JSON.stringify(part.input, null, 2);

  if (running) {
    return (
      <TraceLine status="running">
        <TraceIcon>
          <LoaderCircleIcon className="animate-spin" />
        </TraceIcon>
        <TraceTitle>{toolTitle(part, true)}</TraceTitle>
      </TraceLine>
    );
  }

  return (
    <TraceCollapsible>
      <TraceCollapsibleTrigger>
        <TraceLine status={failed ? "error" : undefined}>
          <TraceIcon>{failed ? <WrenchIcon /> : <CircleCheckIcon />}</TraceIcon>
          <TraceTitle>{toolTitle(part, false)}</TraceTitle>
        </TraceLine>
      </TraceCollapsibleTrigger>
      <TraceCollapsibleContent>
        <CodeBlock size="sm">
          <CodeBlockContent wrap className="max-h-64">
            {failed ? part.errorText : input || "{}"}
          </CodeBlockContent>
        </CodeBlock>
      </TraceCollapsibleContent>
    </TraceCollapsible>
  );
}

/** Turn a thrown request error into text a person can read. */
function readableError(error: Error) {
  try {
    const parsed = JSON.parse(error.message) as { error?: unknown };
    if (typeof parsed.error === "string") return parsed.error;
  } catch {
    // not JSON
  }
  return error.message;
}

export function Thread({
  bot,
  initialMessages,
}: {
  bot: StoredBot;
  initialMessages: GobhiMessage[];
}) {
  // A short-lived expression (hello, done, stopped) that wins over idle/typing.
  const [flash, setFlash] = React.useState<Mood | null>("hello");
  const flashTimer = React.useRef<number | undefined>(undefined);

  function flashMood(mood: Mood, ms: number) {
    window.clearTimeout(flashTimer.current);
    setFlash(mood);
    flashTimer.current = window.setTimeout(() => setFlash(null), ms);
  }

  React.useEffect(() => {
    flashTimer.current = window.setTimeout(() => setFlash(null), 2200);
    return () => window.clearTimeout(flashTimer.current);
  }, []);

  const { messages, sendMessage, status, stop, error, clearError } =
    useChat<GobhiMessage>({
      id: bot.chatId,
      messages: initialMessages,
      onFinish: ({ isAbort, isError }) => {
        if (isAbort) flashMood("stopped", 1500);
        else if (!isError) flashMood("done", 2200);
      },
    });
  const [draft, setDraft] = React.useState("");
  const [copiedId, setCopiedId] = React.useState<string | null>(null);
  const formRef = React.useRef<HTMLFormElement>(null);
  const busy = status === "submitted" || status === "streaming";
  const canSend = draft.trim().length > 0 && !busy;

  function requestBody() {
    return {
      chatId: bot.chatId,
      endUserId: endUserId(),
      bot: { name: bot.name, persona: bot.persona, model: bot.model },
    };
  }

  function submit(text: string) {
    const trimmed = text.trim();
    if (!trimmed || busy) return;
    clearError();
    void sendMessage({ text: trimmed }, { body: requestBody() });
    setDraft("");
  }

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    submit(draft);
  }

  const lastMessage = messages.at(-1);
  const showThinking =
    busy &&
    (lastMessage?.role !== "assistant" || !hasVisibleContent(lastMessage));

  const toolRunning =
    busy &&
    lastMessage?.role === "assistant" &&
    lastMessage.parts.some(
      (part) =>
        part.type === "dynamic-tool" &&
        part.state !== "output-available" &&
        part.state !== "output-error",
    );
  const replying =
    busy &&
    lastMessage?.role === "assistant" &&
    messageText(lastMessage).trim().length > 0;

  // The face follows the same states as the UI below it.
  const mood: Mood = error
    ? "error"
    : busy
      ? toolRunning
        ? "tool"
        : replying
          ? "replying"
          : "thinking"
      : (flash ?? (draft.trim() ? "typing" : "idle"));

  return (
    <MessageScrollerProvider autoScroll>
      <div className="mx-auto flex h-full min-h-0 w-full max-w-3xl flex-col px-4">
        <header className="flex items-center gap-4 py-5">
          <BotFace
            avatar={bot.avatar}
            mood={mood}
            size={88}
            view="3d"
            className="shrink-0"
          />
          <div className="flex min-w-0 flex-col gap-1">
            <div className="flex items-center gap-2">
              <span className="truncate font-medium">{bot.name}</span>
              <span className="shrink-0 rounded-full border px-2 py-0.5 text-xs text-muted-foreground">
                {GROK_MODELS.find((item) => item.id === bot.model)?.label ??
                  bot.model}
              </span>
            </div>
            <div className="line-clamp-2 text-sm text-muted-foreground">
              {bot.persona}
            </div>
          </div>
        </header>

        <div className="flex min-h-0 flex-1 flex-col">
          {messages.length === 0 ? (
            <Empty className="flex-1 border">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <MessageCircleDashedIcon />
                </EmptyMedia>
                <EmptyTitle>Say hi to {bot.name}</EmptyTitle>
                <EmptyDescription>
                  Talk to {bot.name}. This bot remembers the whole conversation.
                </EmptyDescription>
              </EmptyHeader>
              <div className="flex flex-wrap justify-center gap-2">
                {SUGGESTIONS.map((suggestion) => (
                  <Button
                    key={suggestion}
                    type="button"
                    variant="outline"
                    onClick={() => submit(suggestion)}
                  >
                    {suggestion}
                  </Button>
                ))}
              </div>
            </Empty>
          ) : (
            <MessageScroller>
              <MessageScrollerViewport>
                <MessageScrollerContent aria-busy={busy} className="gap-6 py-2">
                  {messages.map((message) => {
                    if (message.role === "user") {
                      return (
                        <MessageScrollerItem
                          key={message.id}
                          messageId={message.id}
                          scrollAnchor
                        >
                          <Message align="end">
                            <MessageContent>
                              <Bubble align="end" variant="muted">
                                <BubbleContent>
                                  {messageText(message)}
                                </BubbleContent>
                              </Bubble>
                            </MessageContent>
                          </Message>
                        </MessageScrollerItem>
                      );
                    }

                    const streaming = busy && message === lastMessage;
                    const blocks = blocksFor(message);
                    const reply = messageText(message).trim();

                    return (
                      <MessageScrollerItem
                        key={message.id}
                        messageId={message.id}
                      >
                        <Message>
                          <MessageContent className="gap-3">
                            {blocks.map((block, index) =>
                              block.kind === "tools" ? (
                                <Trace key={`${message.id}-tools-${index}`}>
                                  {block.parts.map((part) => (
                                    <ToolRow
                                      key={part.toolCallId}
                                      part={part}
                                      streaming={streaming}
                                    />
                                  ))}
                                </Trace>
                              ) : (
                                <Markdown key={`${message.id}-text-${index}`}>
                                  {block.text}
                                </Markdown>
                              ),
                            )}
                            {!streaming && reply ? (
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                className="w-fit text-muted-foreground"
                                onClick={() => {
                                  void navigator.clipboard
                                    .writeText(reply)
                                    .then(() => {
                                      setCopiedId(message.id);
                                      window.setTimeout(
                                        () => setCopiedId(null),
                                        2000,
                                      );
                                    });
                                }}
                              >
                                {copiedId === message.id ? (
                                  <CheckIcon />
                                ) : (
                                  <CopyIcon />
                                )}
                                {copiedId === message.id ? "Copied" : "Copy"}
                              </Button>
                            ) : null}
                          </MessageContent>
                        </Message>
                      </MessageScrollerItem>
                    );
                  })}
                  {showThinking ? (
                    <MessageScrollerItem messageId="thinking">
                      <Message>
                        <MessageContent>
                          <Trace>
                            <TraceLine status="running">
                              <TraceIcon>
                                <LoaderCircleIcon className="animate-spin" />
                              </TraceIcon>
                              <TraceTitle>Thinking</TraceTitle>
                            </TraceLine>
                          </Trace>
                        </MessageContent>
                      </Message>
                    </MessageScrollerItem>
                  ) : null}
                </MessageScrollerContent>
              </MessageScrollerViewport>
              <MessageScrollerButton />
            </MessageScroller>
          )}
        </div>

        <div className="flex flex-col gap-3 py-6">
          {error ? (
            <Alert variant="destructive">
              <AlertTitle>Request failed</AlertTitle>
              <AlertDescription>{readableError(error)}</AlertDescription>
            </Alert>
          ) : null}
          <form ref={formRef} onSubmit={onSubmit}>
            <InputGroup>
              <InputGroupTextarea
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                placeholder={`Message ${bot.name}...`}
                aria-label="Message"
                className="min-h-14"
                onKeyDown={(event) => {
                  if (event.key === "Enter" && !event.shiftKey) {
                    event.preventDefault();
                    formRef.current?.requestSubmit();
                  }
                }}
              />
              <InputGroupAddon align="block-end" className="pt-1">
                {busy ? (
                  <InputGroupButton
                    type="button"
                    variant="default"
                    size="icon-sm"
                    className="ml-auto"
                    aria-label="Stop"
                    onClick={() => stop()}
                  >
                    <SquareIcon />
                  </InputGroupButton>
                ) : (
                  <InputGroupButton
                    type="submit"
                    variant="default"
                    size="icon-sm"
                    className="ml-auto"
                    disabled={!canSend}
                    aria-label="Send"
                  >
                    <ArrowUpIcon />
                  </InputGroupButton>
                )}
              </InputGroupAddon>
            </InputGroup>
          </form>
        </div>
      </div>
    </MessageScrollerProvider>
  );
}
