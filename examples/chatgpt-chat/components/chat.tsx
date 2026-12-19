"use client";

import * as React from "react";
import { useChat } from "@ai-sdk/react";
import type { DynamicToolUIPart, ReasoningUIPart, UIMessage } from "ai";
import {
  ArrowUpIcon,
  BrainIcon,
  CheckIcon,
  CircleCheckIcon,
  CopyIcon,
  LoaderCircleIcon,
  MessageCircleDashedIcon,
  RotateCwIcon,
  SquareIcon,
  WrenchIcon,
} from "lucide-react";

import { Markdown } from "@/components/markdown";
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
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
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
  "Explain how a transformer works in plain words.",
  "What time is it?",
  "Draft a polite email asking for a deadline extension.",
];

const END_USER_KEY = "gobhi-chatgpt-end-user";

function endUserId() {
  const existing = window.localStorage.getItem(END_USER_KEY);
  if (existing) return existing;
  const id = crypto.randomUUID();
  window.localStorage.setItem(END_USER_KEY, id);
  return id;
}

function latestChatId(messages: GobhiMessage[]) {
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const chatId = messages[index]?.metadata?.chatId;
    if (chatId) return chatId;
  }
  return undefined;
}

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
      (part.type === "reasoning" && part.text.trim().length > 0) ||
      part.type === "dynamic-tool",
  );
}

type Block =
  | { kind: "text"; text: string }
  | { kind: "tools"; parts: DynamicToolUIPart[] }
  | { kind: "reasoning"; part: ReasoningUIPart };

function blocksFor(message: GobhiMessage): Block[] {
  const blocks: Block[] = [];
  for (const part of message.parts) {
    if (part.type === "reasoning") {
      if (part.text.trim()) blocks.push({ kind: "reasoning", part });
      continue;
    }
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

function ReasoningRow({ part }: { part: ReasoningUIPart }) {
  const running = part.state === "streaming";
  return (
    <Trace>
      <TraceCollapsible defaultOpen={running}>
        <TraceCollapsibleTrigger>
          <TraceLine status={running ? "running" : undefined}>
            <TraceIcon>
              {running ? (
                <LoaderCircleIcon className="animate-spin" />
              ) : (
                <BrainIcon />
              )}
            </TraceIcon>
            <TraceTitle>{running ? "Thinking" : "Thought"}</TraceTitle>
          </TraceLine>
        </TraceCollapsibleTrigger>
        <TraceCollapsibleContent>
          <div className="max-h-64 overflow-y-auto whitespace-pre-wrap text-sm text-muted-foreground">
            {part.text}
          </div>
        </TraceCollapsibleContent>
      </TraceCollapsible>
    </Trace>
  );
}

export function Chat() {
  const {
    messages,
    sendMessage,
    setMessages,
    status,
    stop,
    error,
    clearError,
  } = useChat<GobhiMessage>({});
  const [draft, setDraft] = React.useState("");
  const [thinking, setThinking] = React.useState(false);
  const [copiedId, setCopiedId] = React.useState<string | null>(null);
  const formRef = React.useRef<HTMLFormElement>(null);
  const busy = status === "submitted" || status === "streaming";
  const canSend = draft.trim().length > 0 && !busy;

  function requestBody() {
    return {
      chatId: latestChatId(messages),
      endUserId: endUserId(),
      thinking,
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

  return (
    <MessageScrollerProvider autoScroll>
      <div className="flex min-h-dvh flex-col">
        <header className="flex items-start justify-between gap-4 py-6">
          <div className="flex flex-col gap-1">
            <div className="font-medium">ChatGPT chat</div>
            <div className="text-sm text-muted-foreground">
              Pinned to openai/gpt-6.2-sol.
            </div>
          </div>
          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  variant="outline"
                  size="icon"
                  aria-label="New chat"
                  disabled={busy || messages.length === 0}
                  onClick={() => {
                    setMessages([]);
                    setDraft("");
                    clearError();
                  }}
                />
              }
            >
              <RotateCwIcon />
            </TooltipTrigger>
            <TooltipContent>New chat</TooltipContent>
          </Tooltip>
        </header>

        <div className="flex min-h-0 flex-1 flex-col">
          {messages.length === 0 ? (
            <Empty className="flex-1 border">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <MessageCircleDashedIcon />
                </EmptyMedia>
                <EmptyTitle>What should we work on?</EmptyTitle>
                <EmptyDescription>
                  Ask ChatGPT. Replies, tool calls, and follow-ups stay in this
                  thread.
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
                              block.kind === "reasoning" ? (
                                <ReasoningRow
                                  key={`${message.id}-reasoning-${index}`}
                                  part={block.part}
                                />
                              ) : block.kind === "tools" ? (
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
              <AlertDescription>{error.message}</AlertDescription>
            </Alert>
          ) : null}
          <form ref={formRef} onSubmit={onSubmit}>
            <InputGroup>
              <InputGroupTextarea
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                placeholder="Message ChatGPT..."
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
                <InputGroupButton
                  type="button"
                  variant={thinking ? "secondary" : "ghost"}
                  size="sm"
                  aria-pressed={thinking}
                  aria-label="Think harder"
                  onClick={() => setThinking((value) => !value)}
                >
                  <BrainIcon />
                  Think
                </InputGroupButton>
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
