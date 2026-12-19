"use client";

import Script from "next/script";
import { useCallback, useEffect, useRef, useState } from "react";
import { SYSTEM_PROMPT } from "../lib/prompts.js";

const starterPrompts = [
  { icon: "✦", title: "Help me learn", text: "Explain a topic I'm curious about in a simple, memorable way." },
  { icon: "⌘", title: "Build something", text: "Help me plan and build a useful project, one step at a time." },
  { icon: "✎", title: "Write with me", text: "Help me write something clear, engaging, and true to my voice." },
  { icon: "↗", title: "Think it through", text: "Help me break down a problem and explore practical options." },
];

function Icon({ name, size = 18 }) {
  const common = { width: size, height: size, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.7, strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true };
  const paths = {
    spark: <><path d="m12 3 1.9 5.8L20 11l-6.1 2.2L12 19l-1.9-5.8L4 11l6.1-2.2L12 3Z"/><path d="m19 14 1.1 2.1L22 17l-1.9.9L19 20l-.9-2.1L16 17l2.1-.9L19 14Z"/></>,
    plus: <><path d="M12 5v14M5 12h14"/></>,
    chat: <><path d="M20 11.5a7.5 7.5 0 0 1-7.5 7.5H5l1.7-3.3A7.5 7.5 0 1 1 20 11.5Z"/></>,
    send: <><path d="m21 3-7.2 18-3.6-7.2L3 10.2 21 3Z"/><path d="M10.2 13.8 15 9"/></>,
    down: <path d="m7 10 5 5 5-5"/>,
    menu: <><path d="M4 6h16M4 12h16M4 18h16"/></>,
    close: <><path d="m18 6-12 12M6 6l12 12"/></>,
    trash: <><path d="M4 7h16M10 11v6M14 11v6M5 7l1 14h12l1-14M9 7V4h6v3"/></>,
    arrow: <><path d="M7 17 17 7M7 7h10v10"/></>,
  };
  return <svg {...common}>{paths[name]}</svg>;
}

function shortTitle(text) {
  const clean = text.replace(/\s+/g, " ").trim();
  return clean.length > 32 ? `${clean.slice(0, 32)}…` : clean || "New chat";
}

export default function Home() {
  const [chats, setChats] = useState([]);
  const [activeId, setActiveId] = useState(null);
  const [input, setInput] = useState("");
  const [model, setModel] = useState("openrouter/free");
  const [models, setModels] = useState([]);
  const [modelQuery, setModelQuery] = useState("");
  const [puterReady, setPuterReady] = useState(false);
  const [puterConnected, setPuterConnected] = useState(false);
  const [puterLoading, setPuterLoading] = useState(false);
  const [puterModels, setPuterModels] = useState([]);
  const [puterError, setPuterError] = useState("");
  const [isStreaming, setIsStreaming] = useState(false);
  const [error, setError] = useState("");
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [modelsOpen, setModelsOpen] = useState(false);
  const endRef = useRef(null);
  const textareaRef = useRef(null);
  const abortRef = useRef(null);

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem("katfish-chats") || "[]");
      if (Array.isArray(saved)) setChats(saved);
    } catch {}
    fetch("/api/models").then((res) => res.json()).then((data) => {
      if (Array.isArray(data.models)) setModels(data.models);
    }).catch(() => {});
    if (window.puter) setPuterReady(true);
  }, []);

  const loadPuterModels = useCallback(async () => {
    if (!window.puter) throw new Error("Puter.js has not loaded yet.");
    const catalog = await window.puter.ai.listModels();
    const actualModels = (Array.isArray(catalog) ? catalog : []).flatMap((item) => {
      const identity = [item.provider, item.name, item.id, item.puterId].filter(Boolean).join(" ").toLowerCase();
      const isClaude = identity.includes("anthropic") || identity.includes("claude");
      const isGpt = identity.includes("openai") || /\bgpt[- .]?\d/i.test(identity);
      if (!isClaude && !isGpt) return [];
      const upstreamId = item.puterId || item.id;
      if (!upstreamId) return [];
      return [{
        id: `puter:${upstreamId}`,
        upstreamId,
        name: item.name || item.id,
        family: isClaude ? "Claude · Anthropic" : "GPT · OpenAI",
      }];
    });
    const uniqueModels = [...new Map(actualModels.map((item) => [item.id, item])).values()]
      .sort((a, b) => a.name.localeCompare(b.name));
    if (!uniqueModels.length) throw new Error("Puter did not return any Claude or GPT models.");
    setPuterModels(uniqueModels);
    setPuterConnected(true);
  }, []);

  useEffect(() => {
    if (!puterReady || !window.puter) return;
    let cancelled = false;
    const restorePuterSession = async () => {
      try {
        if (window.puter.auth.isSignedIn() && !cancelled) await loadPuterModels();
      } catch (loadError) {
        if (!cancelled) setPuterError(loadError.message || "Could not load Puter models.");
      }
    };
    restorePuterSession();
    return () => { cancelled = true; };
  }, [puterReady, loadPuterModels]);

  async function connectPuter() {
    setPuterError("");
    if (!puterReady || !window.puter) {
      setPuterError("Puter.js is still loading. Try again in a moment.");
      return;
    }
    setPuterLoading(true);
    try {
      await window.puter.auth.signIn();
      await loadPuterModels();
    } catch (connectError) {
      setPuterError(connectError?.msg || connectError?.message || "Could not connect to Puter.");
    } finally {
      setPuterLoading(false);
    }
  }

  useEffect(() => {
    try { localStorage.setItem("katfish-chats", JSON.stringify(chats)); } catch {}
  }, [chats]);

  const activeChat = chats.find((chat) => chat.id === activeId);
  const messages = activeChat?.messages || [];

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, isStreaming]);

  const startNewChat = useCallback(() => {
    if (isStreaming) return;
    setActiveId(null);
    setInput("");
    setError("");
    setSidebarOpen(false);
    textareaRef.current?.focus();
  }, [isStreaming]);

  const sendMessage = useCallback(async (text = input) => {
    const prompt = text.trim();
    if (!prompt || isStreaming) return;

    setError("");
    setInput("");
    const chatId = activeId || `${Date.now()}`;
    const userMessage = { role: "user", content: prompt };
    const assistantMessage = { role: "assistant", content: "" };
    const previous = chats.find((chat) => chat.id === chatId);
    const nextMessages = [...(previous?.messages || []), userMessage];
    const nextChat = {
      id: chatId,
      title: previous?.title || shortTitle(prompt),
      updatedAt: Date.now(),
      messages: [...nextMessages, assistantMessage],
    };

    setChats((current) => [nextChat, ...current.filter((chat) => chat.id !== chatId)]);
    setActiveId(chatId);
    setIsStreaming(true);

    const controller = new AbortController();
    abortRef.current = controller;
    try {
      let answer = "";
      const updateAnswer = (value) => {
        answer = value;
        setChats((current) => current.map((chat) => chat.id === chatId
          ? { ...chat, updatedAt: Date.now(), messages: chat.messages.map((message, index) => index === chat.messages.length - 1 ? { ...message, content: answer } : message) }
          : chat));
      };

      if (model.startsWith("puter:")) {
        const selectedPuterModel = puterModels.find((item) => item.id === model);
        if (!window.puter || !selectedPuterModel) throw new Error("Connect Puter and choose one of its listed Claude or GPT models first.");
        const stream = await window.puter.ai.chat(
          [{ role: "system", content: SYSTEM_PROMPT }, ...nextMessages],
          { model: selectedPuterModel.upstreamId, stream: true, signal: controller.signal, fallback: false },
        );
        for await (const part of stream) {
          if (part.type === "error") throw new Error(part.message || "Puter could not complete the request.");
          if (part.type === "text" && typeof part.text === "string") updateAnswer(answer + part.text);
        }
      } else {
        const response = await fetch("/api/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ model, messages: nextMessages }),
          signal: controller.signal,
        });
        if (!response.ok) {
          const data = await response.json().catch(() => ({}));
          throw new Error(data.error || `Request failed (${response.status}).`);
        }
        if (!response.body) throw new Error("This browser could not open the response stream.");

        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";
        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split("\n");
          buffer = lines.pop() || "";
          for (const line of lines) {
            if (!line.startsWith("data:")) continue;
            const data = line.slice(5).trim();
            if (!data || data === "[DONE]") continue;
            try {
              const event = JSON.parse(data);
              if (event.error?.message) throw new Error(event.error.message);
              const delta = event.choices?.[0]?.delta?.content;
              if (typeof delta === "string") updateAnswer(answer + delta);
            } catch (parseError) {
              if (parseError instanceof SyntaxError) continue;
              throw parseError;
            }
          }
        }
      }
      if (!answer) updateAnswer("I didn't receive a response. Please try again.");
    } catch (requestError) {
      if (requestError?.name !== "AbortError") {
        setError(requestError?.msg || requestError?.message || "Something went wrong. Please try again.");
        setChats((current) => current.map((chat) => chat.id === chatId
          ? { ...chat, messages: chat.messages.at(-1)?.content ? chat.messages : chat.messages.slice(0, -1) }
          : chat));
      }
    } finally {
      setIsStreaming(false);
      abortRef.current = null;
    }
  }, [activeId, chats, input, isStreaming, model, puterModels]);

  function onSubmit(event) {
    event.preventDefault();
    sendMessage();
  }

  function selectChat(id) {
    if (isStreaming) return;
    setActiveId(id);
    setError("");
    setSidebarOpen(false);
  }

  function deleteChat(event, id) {
    event.stopPropagation();
    setChats((current) => current.filter((chat) => chat.id !== id));
    if (activeId === id) setActiveId(null);
  }

  const selectedPuterModel = puterModels.find((item) => item.id === model);
  const displayModel = selectedPuterModel?.name || models.find((item) => item.id === model)?.name || "Free Model Router";
  const query = modelQuery.trim().toLowerCase();
  const visibleModels = models.filter((item) => `${item.name} ${item.id}`.toLowerCase().includes(query));
  const visiblePuterModels = puterModels.filter((item) => `${item.name} ${item.id} ${item.family}`.toLowerCase().includes(query));
  const freeModelCount = models.filter((item) => item.id !== "openrouter/free").length;

  return (
    <main className="app-shell">
      <Script src="https://js.puter.com/v2/" strategy="afterInteractive" onReady={() => setPuterReady(true)} onError={() => setPuterError("Could not load Puter.js. Free OpenRouter models are still available.")} />
      {sidebarOpen && <button className="mobile-scrim" aria-label="Close menu" onClick={() => setSidebarOpen(false)} />}
      <aside className={`sidebar ${sidebarOpen ? "sidebar-open" : ""}`}>
        <div className="brand-row">
          <div className="brand-mark"><Icon name="spark" size={21} /></div>
          <span className="brand-name">katfish<span>ai</span></span>
          <button className="icon-button mobile-close" aria-label="Close menu" onClick={() => setSidebarOpen(false)}><Icon name="close" /></button>
        </div>
        <button className="new-chat-button" onClick={startNewChat}>
          <Icon name="plus" size={17} /><span>New chat</span><kbd>⌘ K</kbd>
        </button>
        <div className="sidebar-label">YOUR CHATS <span>{chats.length}</span></div>
        <div className="chat-list">
          {chats.length === 0 ? <p className="empty-history">Your conversations will show up here.</p> : chats.map((chat) => (
            <button key={chat.id} className={`history-item ${activeId === chat.id ? "history-active" : ""}`} onClick={() => selectChat(chat.id)}>
              <Icon name="chat" size={16} /><span className="history-title">{chat.title}</span>
              <span className="history-actions"><span className="history-dot" /><span className="delete-chat" role="button" aria-label={`Delete ${chat.title}`} onClick={(event) => deleteChat(event, chat.id)}><Icon name="trash" size={14} /></span></span>
            </button>
          ))}
        </div>
        <div className="sidebar-bottom">
          <div className="connection-pill"><span className="connection-dot" /><span>Free OpenRouter · optional Puter</span></div>
          <div className="user-card"><div className="avatar">K</div><div className="user-meta"><strong>Your space</strong><span>Personal assistant</span></div><span className="user-menu">···</span></div>
        </div>
      </aside>

      <section className="main-panel">
        <header className="topbar">
          <button className="icon-button mobile-menu" aria-label="Open menu" onClick={() => setSidebarOpen(true)}><Icon name="menu" /></button>
          <div className="top-context"><span className="context-dot" /> Your all-in-one assistant</div>
          <div className="top-actions">
            <div className="model-wrap">
              <button className="model-button" onClick={() => setModelsOpen((open) => !open)} aria-expanded={modelsOpen}>
                <span className="model-spark"><Icon name="spark" size={14} /></span><span className="model-name">{displayModel}</span><Icon name="down" size={14} />
              </button>
              {modelsOpen && <>
                <button className="click-away" aria-label="Close model menu" onClick={() => setModelsOpen(false)} />
                <div className="model-menu">
                  <input className="model-search" type="search" value={modelQuery} onChange={(event) => setModelQuery(event.target.value)} placeholder="Search model names…" aria-label="Search models" />
                  <p className="model-menu-label">CLAUDE & GPT VIA PUTER</p>
                  {visiblePuterModels.map((item) => <button key={item.id} className={`model-option ${model === item.id ? "model-selected" : ""}`} onClick={() => { setModel(item.id); setModelsOpen(false); setModelQuery(""); }}><span>{item.name}</span><small>{item.family} · {item.upstreamId}</small></button>)}
                  {!puterConnected && <button className="puter-connect-button" onClick={connectPuter} disabled={puterLoading || !puterReady}>{puterLoading ? "Connecting…" : puterReady ? "Connect Puter to load Claude & GPT" : "Loading Puter…"}</button>}
                  {puterConnected && !visiblePuterModels.length && <p className="models-hint">No Claude or GPT models match that search.</p>}
                  <p className="puter-disclaimer">Puter uses your own account’s limited monthly free allowance, not unlimited free access. If it’s exhausted, cancel any upgrade prompt to avoid paying. Katfish disables provider fallbacks.</p>
                  {puterError && <p className="puter-error">{puterError}</p>}
                  <p className="model-menu-label puter-label">OPENROUTER FREE TEXT MODELS · {freeModelCount}</p>
                  {visibleModels.map((item) => <button key={item.id} className={`model-option ${model === item.id ? "model-selected" : ""}`} onClick={() => { setModel(item.id); setModelsOpen(false); setModelQuery(""); }}><span>{item.name}</span><small>{item.id === "openrouter/free" ? "Automatically picks from free models only" : item.id}</small></button>)}
                  {!models.length && <p className="models-hint">OpenRouter's free model catalog is unavailable right now. The free router can still be selected.</p>}
                  {!!models.length && !visibleModels.length && !visiblePuterModels.length && <p className="models-hint">No models match that search.</p>}
                  <p className="models-hint">OpenRouter free endpoints can be rate-limited or temporarily unavailable.</p>
                </div>
              </>}
            </div>
            <button className="header-new-chat" onClick={startNewChat}><Icon name="plus" size={16} /><span>New chat</span></button>
          </div>
        </header>

        <div className={`conversation ${messages.length ? "conversation-active" : ""}`}>
          {messages.length === 0 ? (
            <div className="welcome-wrap">
              <div className="welcome-orb"><div className="orb-core"><Icon name="spark" size={29} /></div><span className="orb-ring ring-one"/><span className="orb-ring ring-two"/></div>
              <div className="welcome-eyebrow"><span /> A LITTLE BIT OF EVERYTHING <span /></div>
              <h1>Hey there.<br /><span>What’s on your mind?</span></h1>
              <p className="welcome-copy">Your ideas, questions, plans, and half-formed thoughts<br className="desktop-break" /> are all welcome here.</p>
              <div className="starter-grid">
                {starterPrompts.map((item) => <button className="starter-card" key={item.title} onClick={() => sendMessage(item.text)}>
                  <span className="starter-icon">{item.icon}</span><span className="starter-title">{item.title}</span><span className="starter-text">{item.text}</span><span className="starter-arrow"><Icon name="arrow" size={15} /></span>
                </button>)}
              </div>
            </div>
          ) : (
            <div className="message-list">
              <div className="conversation-heading"><div><span className="conversation-label">YOUR CONVERSATION</span><h2>{activeChat?.title || "New chat"}</h2></div><span className="model-caption"><span className="connection-dot" /> {displayModel}</span></div>
              {messages.map((message, index) => <article className={`message-row ${message.role === "user" ? "user-row" : "assistant-row"}`} key={`${activeId}-${index}`}>
                {message.role === "assistant" && <div className="message-avatar"><Icon name="spark" size={17} /></div>}
                <div className="message-content"><span className="message-author">{message.role === "user" ? "You" : "Katfish"}</span><div className="message-text">{message.content || (isStreaming && index === messages.length - 1 ? <span className="typing-dots"><i/><i/><i/></span> : "")}</div></div>
                {message.role === "user" && <div className="user-message-avatar">Y</div>}
              </article>)}
              <div ref={endRef} />
            </div>
          )}
        </div>

        <div className="composer-area">
          {error && <div className="error-banner"><span>{error}</span><button onClick={() => setError("")}>Dismiss</button></div>}
          <form className="composer" onSubmit={onSubmit}>
            <textarea ref={textareaRef} value={input} onChange={(event) => setInput(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); onSubmit(event); } }} placeholder="Ask anything, or just start typing…" rows={1} aria-label="Message Katfish" />
            <div className="composer-footer"><span className="composer-hint"><span className="hint-spark">✦</span> Curious minds welcome <span className="shortcut-hint">↵ to send · shift + ↵ for a new line</span></span>
              {isStreaming ? <button type="button" className="send-button stop-button" onClick={() => abortRef.current?.abort()} aria-label="Stop generating"><span className="stop-square" /></button> : <button type="submit" className="send-button" disabled={!input.trim()} aria-label="Send message"><Icon name="send" size={17} /></button>}
            </div>
          </form>
          <p className="disclaimer">Katfish can make mistakes. Check important information. <span>·</span> Free-model limits and availability can vary.</p>
        </div>
      </section>
    </main>
  );
}
