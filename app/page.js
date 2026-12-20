"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { getSupabaseBrowserClient } from "../lib/supabase-browser.js";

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
    search: <><circle cx="10.8" cy="10.8" r="6.8"/><path d="m16 16 4.5 4.5"/></>,
    send: <><path d="m21 3-7.2 18-3.6-7.2L3 10.2 21 3Z"/><path d="M10.2 13.8 15 9"/></>,
    down: <path d="m7 10 5 5 5-5"/>,
    menu: <><path d="M4 6h16M4 12h16M4 18h16"/></>,
    close: <><path d="m18 6-12 12M6 6l12 12"/></>,
    trash: <><path d="M4 7h16M10 11v6M14 11v6M5 7l1 14h12l1-14M9 7V4h6v3"/></>,
    edit: <><path d="m15 5 4 4M4 20l4-.8L19 8a2.8 2.8 0 0 0-4-4L4 15l0 5Z"/></>,
    download: <><path d="M12 3v12M7 10l5 5 5-5M5 20h14"/></>,
    arrow: <><path d="M7 17 17 7M7 7h10v10"/></>,
    globe: <><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a15 15 0 0 1 0 18M12 3a15 15 0 0 0 0 18"/></>,
    image: <><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8.5" cy="9" r="1.5"/><path d="m21 15-5-5L5 20"/></>,
    paperclip: <path d="m21.4 11.1-8.5 8.5a5.5 5.5 0 0 1-7.8-7.8l9.2-9.2a3.7 3.7 0 0 1 5.2 5.2l-9.2 9.2a1.8 1.8 0 0 1-2.6-2.6l8.5-8.5"/>,
    mic: <><rect x="9" y="3" width="6" height="12" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3M9 21h6"/></>,
    volume: <><path d="M11 5 6 9H3v6h3l5 4V5Z"/><path d="M15.5 8.5a5 5 0 0 1 0 7M19 5a10 10 0 0 1 0 14"/></>,
    settings: <><path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/></>,
  };
  return <svg {...common}>{paths[name]}</svg>;
}

function shortTitle(text) {
  const clean = text.replace(/\s+/g, " ").trim();
  return clean.length > 32 ? `${clean.slice(0, 32)}…` : clean || "New chat";
}

function readImageAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => typeof reader.result === "string" ? resolve(reader.result) : reject(new Error("Could not read that image."));
    reader.onerror = () => reject(new Error("Could not read that image."));
    reader.readAsDataURL(file);
  });
}

function normalizeChat(chat) {
  if (!chat || (typeof chat.id !== "string" && typeof chat.id !== "number")) return null;
  const messages = Array.isArray(chat.messages) ? chat.messages.flatMap((message) => {
    if (!message || !["user", "assistant"].includes(message.role) || typeof message.content !== "string") return [];
    const normalized = { role: message.role, content: message.content };
    if (message.webSearch === true) normalized.webSearch = true;
    if (message.allMind === true) {
      normalized.allMind = true;
      for (const field of ["participatingModels", "failedModels"]) {
        if (Array.isArray(message[field])) normalized[field] = message[field]
          .filter((item) => item && typeof item.id === "string" && typeof item.name === "string")
          .map((item) => ({ id: item.id.slice(0, 200), name: item.name.slice(0, 240), provider: typeof item.provider === "string" ? item.provider.slice(0, 80) : "" }));
      }
    }
    if (Array.isArray(message.attachments)) {
      normalized.attachments = message.attachments
        .filter((attachment) => attachment && typeof attachment.name === "string")
        .map((attachment) => ({ name: attachment.name.slice(0, 180), type: typeof attachment.type === "string" ? attachment.type.slice(0, 80) : "" }));
    }
    if (Array.isArray(message.sources)) {
      normalized.sources = message.sources.flatMap((source) => {
        if (typeof source?.url !== "string" || typeof source?.title !== "string") return [];
        try {
          const url = new URL(source.url);
          return ["http:", "https:"].includes(url.protocol)
            ? [{ url: url.toString(), title: source.title.slice(0, 300), ...(typeof source.snippet === "string" ? { snippet: source.snippet.slice(0, 1200) } : {}) }]
            : [];
        } catch {
          return [];
        }
      });
    }
    return [normalized];
  }) : [];
  return {
    id: String(chat.id).slice(0, 80),
    title: typeof chat.title === "string" ? chat.title.slice(0, 120) : "New chat",
    messages,
    updatedAt: chat.updatedAt ?? null,
    projectId: typeof chat.projectId === "string" ? chat.projectId.slice(0, 80) : null,
  };
}

function normalizeChats(value) {
  if (!Array.isArray(value)) return [];
  const chats = value.map(normalizeChat).filter(Boolean);
  return Array.from(new Map(chats.map((chat) => [chat.id, chat])).values());
}

const MAX_IMAGE_COUNT = 3;
const MAX_IMAGE_BYTES = 2_000_000;
const ACCEPTED_IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp", "image/gif"]);

export default function Home() {
  const [chats, setChats] = useState([]);
  const [projects, setProjects] = useState([]);
  const [projectFilter, setProjectFilter] = useState(null);
  const [chatQuery, setChatQuery] = useState("");
  const [activeId, setActiveId] = useState(null);
  const [input, setInput] = useState("");
  const [model, setModel] = useState("openrouter/free");
  const [chatMode, setChatMode] = useState("standard");
  const [allMindProgress, setAllMindProgress] = useState(null);
  const [models, setModels] = useState([]);
  const [modelQuery, setModelQuery] = useState("");
  const [isPreparing, setIsPreparing] = useState(false);
  const [isStreaming, setIsStreaming] = useState(false);
  const [webSearch, setWebSearch] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [voiceStatus, setVoiceStatus] = useState("");
  const [speakingMessageId, setSpeakingMessageId] = useState(null);
  const [attachments, setAttachments] = useState([]);
  const [error, setError] = useState("");
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [modelsOpen, setModelsOpen] = useState(false);
  const [supabaseClient, setSupabaseClient] = useState(null);
  const [authUser, setAuthUser] = useState(null);
  const [authReady, setAuthReady] = useState(false);
  const [authOpen, setAuthOpen] = useState(false);
  const [authEmail, setAuthEmail] = useState("");
  const [authBusy, setAuthBusy] = useState(false);
  const [authMessage, setAuthMessage] = useState("");
  const [cloudChatsReady, setCloudChatsReady] = useState(true);
  const [cloudLoadFailed, setCloudLoadFailed] = useState(false);
  const [cloudChatsOwnerId, setCloudChatsOwnerId] = useState(null);
  const [chatSyncStatus, setChatSyncStatus] = useState("");
  const [chatsLoaded, setChatsLoaded] = useState(false);
  const localChatsRef = useRef([]);
  const localProjectsRef = useRef([]);
  const [memoryOpen, setMemoryOpen] = useState(false);
  const [memoryText, setMemoryText] = useState("");
  const [instructionsOpen, setInstructionsOpen] = useState(false);
  const [customInstructions, setCustomInstructions] = useState("");
  const [instructionsStatus, setInstructionsStatus] = useState("");
  const [memoryBusy, setMemoryBusy] = useState(false);
  const [memoryStatus, setMemoryStatus] = useState("");
  const endRef = useRef(null);
  const textareaRef = useRef(null);
  const imageInputRef = useRef(null);
  const attachmentUrlsRef = useRef(new Set());
  const recognitionRef = useRef(null);
  const speechUtteranceRef = useRef(null);
  const abortRef = useRef(null);
  const requestLockRef = useRef(false);
  const sessionRef = useRef(null);

  useEffect(() => () => {
    attachmentUrlsRef.current.forEach((url) => URL.revokeObjectURL(url));
    attachmentUrlsRef.current.clear();
    recognitionRef.current?.abort();
    window.speechSynthesis?.cancel();
  }, []);

  useEffect(() => {
    let saved = [];
    try {
      saved = normalizeChats(JSON.parse(localStorage.getItem("katfish-chats") || "[]"));
    } catch {
      try { localStorage.removeItem("katfish-chats"); } catch {}
    }
    localChatsRef.current = saved;
    let savedProjects = [];
    try {
      const storedProjects = JSON.parse(localStorage.getItem("katfish-projects") || "[]");
      if (Array.isArray(storedProjects)) savedProjects = storedProjects
        .filter((project) => project && typeof project.id === "string" && typeof project.name === "string")
        .map((project) => ({ id: project.id.slice(0, 80), name: project.name.trim().slice(0, 60) }))
        .filter((project) => project.id && project.name);
    } catch {
      try { localStorage.removeItem("katfish-projects"); } catch {}
    }
    localProjectsRef.current = savedProjects;
    setProjects(savedProjects);
    try {
      setCustomInstructions(localStorage.getItem("katfish-custom-instructions") || "");
    } catch {}
    setChatsLoaded(true);
    fetch("/api/models").then((res) => res.json()).then((data) => {
      if (Array.isArray(data.models)) setModels(data.models);
    }).catch(() => {});
  }, []);

  useEffect(() => {
    const client = getSupabaseBrowserClient();
    if (!client) {
      setAuthReady(true);
      return;
    }

    setSupabaseClient(client);
    let active = true;
    client.auth.getSession().then(({ data }) => {
      if (!active) return;
      sessionRef.current = data.session;
      setAuthUser(data.session?.user || null);
      setAuthReady(true);
    }).catch(() => setAuthReady(true));

    const { data: { subscription } } = client.auth.onAuthStateChange((event, session) => {
      sessionRef.current = session;
      setAuthUser(session?.user || null);
      setAuthReady(true);
      if (event === "SIGNED_IN") {
        setAuthOpen(false);
        setMemoryStatus("");
      }
      if (!session) setMemoryText("");
    });
    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (!supabaseClient || !authUser?.id) {
      setMemoryText("");
      return;
    }

    let active = true;
    setMemoryBusy(true);
    supabaseClient.from("katfish_memories").select("content")
      .eq("user_id", authUser.id).maybeSingle()
      .then(({ data, error: memoryError }) => {
        if (!active) return;
        setMemoryText(memoryError ? "" : data?.content || "");
        setMemoryStatus(memoryError ? "Could not load your saved memory." : "");
      })
      .catch(() => {
        if (active) setMemoryStatus("Could not load your saved memory.");
      })
      .finally(() => {
        if (active) setMemoryBusy(false);
      });
    return () => { active = false; };
  }, [supabaseClient, authUser?.id]);

  async function sendSignInLink(event) {
    event.preventDefault();
    if (!supabaseClient || !authEmail.trim()) return;
    setAuthBusy(true);
    setAuthMessage("");
    try {
      const { error: signInError } = await supabaseClient.auth.signInWithOtp({
        email: authEmail.trim(),
        options: { emailRedirectTo: window.location.origin },
      });
      setAuthMessage(signInError
        ? signInError.message
        : "Sign-in link sent. Check your email to access your cloud chats and memory.");
    } catch (signInError) {
      setAuthMessage(signInError?.message || "Could not send the sign-in link. Please try again.");
    } finally {
      setAuthBusy(false);
    }
  }

  async function signInWithGoogle() {
    if (!supabaseClient || authBusy) return;
    setAuthBusy(true);
    setAuthMessage("");
    try {
      const { error: signInError } = await supabaseClient.auth.signInWithOAuth({
        provider: "google",
        options: { redirectTo: window.location.origin },
      });
      if (signInError) setAuthMessage(signInError.message);
    } catch (signInError) {
      setAuthMessage(signInError?.message || "Could not start Google sign-in. Please try again.");
    } finally {
      setAuthBusy(false);
    }
  }

  async function signOut() {
    if (!supabaseClient || authBusy) return;
    setAuthBusy(true);
    try {
      const { error: signOutError } = await supabaseClient.auth.signOut();
      if (signOutError) setAuthMessage(signOutError.message);
      else {
        setAuthOpen(false);
        setMemoryOpen(false);
        setAuthMessage("");
      }
    } catch (signOutError) {
      setAuthMessage(signOutError?.message || "Could not sign out. Check your connection and try again.");
    } finally {
      setAuthBusy(false);
    }
  }

  function saveCustomInstructions() {
    const content = customInstructions.trim();
    if (content.length > 2000) {
      setInstructionsStatus("Custom instructions must be 2,000 characters or fewer.");
      return;
    }
    try {
      if (content) localStorage.setItem("katfish-custom-instructions", content);
      else localStorage.removeItem("katfish-custom-instructions");
      setCustomInstructions(content);
      setInstructionsStatus(content ? "Saved on this device." : "Custom instructions cleared.");
    } catch {
      setInstructionsStatus("Could not save instructions in this browser.");
    }
  }

  function clearCustomInstructions() {
    try {
      localStorage.removeItem("katfish-custom-instructions");
      setCustomInstructions("");
      setInstructionsStatus("Custom instructions cleared.");
    } catch {
      setInstructionsStatus("Could not clear instructions in this browser.");
    }
  }

  async function saveMemory() {
    if (!supabaseClient || !authUser || memoryBusy) return;
    const content = memoryText.trim();
    if (content.length > 4000) {
      setMemoryStatus("Memory must be 4,000 characters or fewer.");
      return;
    }

    setMemoryBusy(true);
    setMemoryStatus("");
    try {
      const result = content
        ? await supabaseClient.from("katfish_memories").upsert({ user_id: authUser.id, content }, { onConflict: "user_id" })
        : await supabaseClient.from("katfish_memories").delete().eq("user_id", authUser.id);
      setMemoryStatus(result.error ? result.error.message : content ? "Memory saved to your account." : "Memory cleared.");
      if (!result.error) setMemoryText(content);
    } catch (saveError) {
      setMemoryStatus(saveError?.message || "Could not save your memory. Check your connection and try again.");
    } finally {
      setMemoryBusy(false);
    }
  }

  async function clearMemory() {
    if (!supabaseClient || !authUser || memoryBusy || !window.confirm("Delete your saved Katfish memory?")) return;
    setMemoryBusy(true);
    setMemoryStatus("");
    try {
      const { error: deleteError } = await supabaseClient.from("katfish_memories").delete().eq("user_id", authUser.id);
      if (deleteError) setMemoryStatus(deleteError.message);
      else {
        setMemoryText("");
        setMemoryStatus("Memory cleared.");
      }
    } catch (deleteError) {
      setMemoryStatus(deleteError?.message || "Could not clear your memory. Check your connection and try again.");
    } finally {
      setMemoryBusy(false);
    }
  }

  const saveCloudChat = useCallback(async (chat, ownerId = authUser?.id) => {
    if (!supabaseClient || !ownerId) return { error: new Error("Sign in to sync chats.") };
    return supabaseClient.from("katfish_chats").upsert({
      user_id: ownerId,
      id: String(chat.id),
      title: String(chat.title || "New chat").slice(0, 120),
      messages: Array.isArray(chat.messages) ? chat.messages : [],
      project_id: typeof chat.projectId === "string" ? chat.projectId : null,
    }, { onConflict: "user_id,id" });
  }, [supabaseClient, authUser?.id]);

  useEffect(() => {
    if (!chatsLoaded || !authReady || authUser) return;
    localChatsRef.current = chats;
    const persistChats = () => {
      try { localStorage.setItem("katfish-chats", JSON.stringify(chats)); } catch {}
    };
    const timer = window.setTimeout(persistChats, 300);
    window.addEventListener("pagehide", persistChats);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("pagehide", persistChats);
    };
  }, [chats, authUser, authReady, chatsLoaded]);

  useEffect(() => {
    if (authUser || !chatsLoaded) return;
    localProjectsRef.current = projects;
    try { localStorage.setItem("katfish-projects", JSON.stringify(projects)); } catch {}
  }, [projects, authUser, chatsLoaded]);

  useEffect(() => {
    if (!authReady || !chatsLoaded) return;
    if (!authUser || !supabaseClient) {
      setCloudChatsOwnerId(null);
      setCloudChatsReady(true);
      setChatSyncStatus("");
      if (!authUser) {
        setChats(localChatsRef.current);
        setProjects(localProjectsRef.current);
        setProjectFilter(null);
      }
      return;
    }

    let cancelled = false;
    setChats([]);
    setProjects([]);
    setActiveId(null);
    setProjectFilter(null);
    setCloudChatsReady(false);
    setCloudLoadFailed(false);
    setChatSyncStatus("Loading your saved chats…");
    const loadCloudChats = async () => {
      const { data: projectRows, error: projectLoadError } = await supabaseClient
        .from("katfish_projects")
        .select("id,name")
        .order("name", { ascending: true });
      if (cancelled) return;
      if (projectLoadError) {
        setCloudChatsOwnerId(null);
        setCloudLoadFailed(true);
        setChatSyncStatus(`Could not load projects: ${projectLoadError.message}`);
        setCloudChatsReady(true);
        setProjects(localProjectsRef.current);
        setChats(localChatsRef.current);
        return;
      }
      let cloudProjects = (projectRows || []).map((project) => ({ id: project.id, name: project.name }));
      const localProjects = localProjectsRef.current;
      if (localProjects.length && window.confirm(`Import ${localProjects.length} project${localProjects.length === 1 ? "" : "s"} saved on this device into ${authUser.email || "your account"}?`)) {
        const projectUpsert = await supabaseClient.from("katfish_projects").upsert(
          localProjects.map((project) => ({ user_id: authUser.id, id: project.id, name: String(project.name || "Project").trim().slice(0, 60) })),
          { onConflict: "user_id,id" },
        );
        if (!projectUpsert.error) {
          const mergedProjects = new Map(cloudProjects.map((project) => [project.id, project]));
          localProjects.forEach((project) => mergedProjects.set(project.id, { id: project.id, name: project.name }));
          cloudProjects = Array.from(mergedProjects.values()).sort((a, b) => a.name.localeCompare(b.name));
          localProjectsRef.current = [];
          try { localStorage.setItem("katfish-projects", "[]"); } catch {}
        } else {
          setChatSyncStatus(`Could not import local projects: ${projectUpsert.error.message}`);
        }
      }
      setProjects(cloudProjects);
      setProjectFilter((current) => cloudProjects.some((project) => project.id === current) ? current : null);
      const { data, error: loadError } = await supabaseClient
        .from("katfish_chats")
        .select("id,title,messages,updated_at,project_id")
        .order("updated_at", { ascending: false });
      if (cancelled) return;
      if (loadError) {
        setCloudChatsOwnerId(null);
        setCloudLoadFailed(true);
        setChatSyncStatus(`Could not load cloud chats: ${loadError.message}`);
        setCloudChatsReady(true);
        setChats(localChatsRef.current);
        return;
      }

      setCloudLoadFailed(false);
      setCloudChatsOwnerId(authUser.id);
      const cloudChats = normalizeChats((data || []).map((chat) => ({
        id: chat.id,
        title: chat.title || "New chat",
        messages: chat.messages,
        updatedAt: chat.updated_at,
        projectId: chat.project_id || null,
      })));
      setChats(cloudChats);
      setChatSyncStatus("Your chats are synced.");

      const localChats = localChatsRef.current;
      if (localChats.length && window.confirm(`Import ${localChats.length} chat${localChats.length === 1 ? "" : "s"} saved on this device into ${authUser.email || "your account"}? They will then be available on your other signed-in devices.`)) {
        const cloudIds = new Set(cloudChats.map((chat) => String(chat.id)));
        const cloudProjectIds = new Set(cloudProjects.map((project) => project.id));
        const toImport = localChats
          .filter((chat) => !cloudIds.has(String(chat.id)))
          .map((chat) => ({ ...chat, projectId: cloudProjectIds.has(chat.projectId) ? chat.projectId : null }));
        const results = await Promise.all(toImport.map((chat) => saveCloudChat(chat, authUser.id)));
        if (cancelled) return;
        const failed = results.some((result) => result.error);
        if (!failed) {
          const merged = [...cloudChats, ...toImport].sort((a, b) => Number(b.updatedAt || 0) - Number(a.updatedAt || 0));
          setChats(merged);
          localChatsRef.current = [];
          try { localStorage.setItem("katfish-chats", "[]"); } catch {}
          setChatSyncStatus(toImport.length ? "Local chats imported to your account." : "Your chats are synced.");
        } else {
          setChatSyncStatus("Some local chats could not be imported. Your original chats remain on this device.");
        }
      }
      setCloudChatsReady(true);
    };
    loadCloudChats().catch((loadError) => {
      if (cancelled) return;
      setCloudChatsOwnerId(null);
      setCloudLoadFailed(true);
      setProjects(localProjectsRef.current);
      setChats(localChatsRef.current);
      setCloudChatsReady(true);
      setChatSyncStatus(`Could not load your cloud data: ${loadError?.message || "Check your connection and try again."}`);
    });
    return () => { cancelled = true; };
  }, [authReady, authUser?.id, chatsLoaded, supabaseClient, saveCloudChat]);

  useEffect(() => {
    if (!authUser || !supabaseClient || !cloudChatsReady || !chatsLoaded || cloudLoadFailed || cloudChatsOwnerId !== authUser.id) return;
    let active = true;
    const timer = setTimeout(async () => {
      try {
        const results = await Promise.all(chats.map((chat) => saveCloudChat(chat)));
        if (!active) return;
        const failed = results.find((result) => result.error);
        setChatSyncStatus(failed ? `Chat sync failed: ${failed.error.message}` : "Your chats are synced.");
      } catch (syncError) {
        if (active) setChatSyncStatus(`Chat sync failed: ${syncError?.message || "Check your connection and try again."}`);
      }
    }, 600);
    return () => { active = false; clearTimeout(timer); };
  }, [chats, authUser?.id, supabaseClient, cloudChatsReady, cloudLoadFailed, cloudChatsOwnerId, chatsLoaded, saveCloudChat]);

  const projectChats = projectFilter ? chats.filter((chat) => chat.projectId === projectFilter) : chats;
  const normalizedChatQuery = chatQuery.trim().toLocaleLowerCase();
  const visibleChats = normalizedChatQuery
    ? projectChats.filter((chat) => {
        const searchableText = [
          chat.title,
          ...(chat.messages || []).flatMap((message) => [
            typeof message.content === "string" ? message.content : "",
            ...(message.attachments || []).map((attachment) => attachment.name || ""),
          ]),
        ].join(" ").toLocaleLowerCase();
        return searchableText.includes(normalizedChatQuery);
      })
    : projectChats;
  const activeChat = chats.find((chat) => chat.id === activeId);
  const messages = activeChat?.messages || [];

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, isStreaming]);

  const startNewChat = useCallback(() => {
    if (isStreaming || isPreparing) return;
    setActiveId(null);
    setInput("");
    setError("");
    setAllMindProgress(null);
    setSidebarOpen(false);
    textareaRef.current?.focus();
  }, [isPreparing, isStreaming]);

  useEffect(() => {
    const onShortcut = (event) => {
      if (!(event.metaKey || event.ctrlKey) || event.altKey || event.key.toLowerCase() !== "k") return;
      if (event.target instanceof Element && event.target.closest("input, textarea, [contenteditable='true']")) return;
      event.preventDefault();
      startNewChat();
    };
    window.addEventListener("keydown", onShortcut);
    return () => window.removeEventListener("keydown", onShortcut);
  }, [startNewChat]);

  const sendMessage = useCallback(async (text = input) => {
    const selectedAttachments = [...attachments];
    const typedPrompt = text.trim();
    const prompt = typedPrompt || (selectedAttachments.length ? "Please describe the attached image(s)." : "");
    if ((!prompt && !selectedAttachments.length) || isStreaming || requestLockRef.current) return;
    if (chatMode === "all-mind" && selectedAttachments.length) {
      setError("ALL-MIND accepts text questions only. Remove the image attachment or switch to standard chat.");
      return;
    }
    if (prompt.length > 20000) {
      setError("Messages must be 20,000 characters or fewer.");
      return;
    }
    if (webSearch && !typedPrompt) {
      setError("Type a question to search the web along with your image.");
      return;
    }

    requestLockRef.current = true;
    setIsPreparing(true);
    let imagePayload = [];
    try {
      imagePayload = await Promise.all(selectedAttachments.map(async (attachment) => ({
        name: attachment.file.name,
        type: attachment.file.type,
        dataUrl: await readImageAsDataUrl(attachment.file),
      })));
    } catch (readError) {
      requestLockRef.current = false;
      setIsPreparing(false);
      setError(readError?.message || "Could not read an attached image.");
      return;
    }

    setError("");
    setAllMindProgress(chatMode === "all-mind" ? { models: [], statuses: {}, synthesis: { status: "discovering" }, participating: [], failed: [] } : null);
    if (window.speechSynthesis?.speaking) {
      window.speechSynthesis.cancel();
      speechUtteranceRef.current = null;
      setSpeakingMessageId(null);
    }
    setInput("");
    selectedAttachments.forEach((attachment) => {
      URL.revokeObjectURL(attachment.previewUrl);
      attachmentUrlsRef.current.delete(attachment.previewUrl);
    });
    setAttachments([]);
    const chatId = activeId || `${Date.now()}`;
    const userMessage = { role: "user", content: prompt, ...(selectedAttachments.length ? { attachments: selectedAttachments.map(({ file }) => ({ name: file.name, type: file.type })) } : {}), ...(webSearch ? { webSearch: true } : {}) };
    const assistantMessage = { role: "assistant", content: "", ...(webSearch ? { sources: [] } : {}) };
    const previous = chats.find((chat) => chat.id === chatId);
    const nextMessages = [...(previous?.messages || []), userMessage];
    let remainingContextChars = 80_000;
    const requestMessages = [];
    for (const message of nextMessages.slice(-60).reverse()) {
      if (remainingContextChars <= 0) break;
      const contentLimit = Math.min(remainingContextChars, 20_000);
      const content = message.content.length > contentLimit
        ? contentLimit > 1 ? `${message.content.slice(-(contentLimit - 1))}…` : "…"
        : message.content;
      requestMessages.unshift({ ...message, content });
      remainingContextChars -= content.length;
    }
    const nextChat = {
      id: chatId,
      title: previous?.title || shortTitle(prompt),
      updatedAt: Date.now(),
      projectId: previous?.projectId || projectFilter || null,
      messages: [...nextMessages, assistantMessage],
    };

    setChats((current) => [nextChat, ...current.filter((chat) => chat.id !== chatId)]);
    setActiveId(chatId);
    setIsPreparing(false);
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
      const updateSources = (sources) => {
        setChats((current) => current.map((chat) => chat.id === chatId
          ? { ...chat, messages: chat.messages.map((message, index) => index === chat.messages.length - 1 ? { ...message, sources } : message) }
          : chat));
      };

      const headers = { "Content-Type": "application/json" };
      const { data: { session } } = supabaseClient
        ? await supabaseClient.auth.getSession()
        : { data: { session: null } };
      if (session?.access_token) headers.Authorization = `Bearer ${session.access_token}`;
      const response = await fetch("/api/chat", {
        method: "POST",
        headers,
        body: JSON.stringify({ model, messages: requestMessages, webSearch, attachments: imagePayload, customInstructions, mode: chatMode }),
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
            if (Array.isArray(event.katfish_sources)) {
              updateSources(event.katfish_sources);
              continue;
            }
            if (event.katfish_all_mind) {
              const progressEvent = event.katfish_all_mind;
              if (progressEvent.type === "error") {
                setAllMindProgress((current) => current ? { ...current, synthesis: { status: "failed", detail: progressEvent.message || "No synthesis available." } } : current);
                throw new Error(progressEvent.message || "ALL-MIND failed.");
              }
              if (progressEvent.type === "start") {
                setAllMindProgress({ models: progressEvent.models || [], statuses: Object.fromEntries((progressEvent.models || []).map((item) => [item.id, { status: "waiting", name: item.name, provider: item.provider }])), synthesis: { status: "waiting" }, participating: [], failed: [] });
              } else if (progressEvent.type === "model_status") {
                setAllMindProgress((current) => current ? { ...current, statuses: { ...current.statuses, [progressEvent.id]: { status: progressEvent.status, detail: progressEvent.detail, name: progressEvent.name, provider: progressEvent.provider } } } : current);
              } else if (progressEvent.type === "synthesis_status") {
                setAllMindProgress((current) => current ? { ...current, synthesis: { status: progressEvent.status, model: progressEvent.model, detail: progressEvent.detail } } : current);
              } else if (progressEvent.type === "sources" && Array.isArray(progressEvent.sources)) {
                updateSources(progressEvent.sources);
              } else if (progressEvent.type === "result_meta") {
                const participatingModels = Array.isArray(progressEvent.participating) ? progressEvent.participating : [];
                const failedModels = Array.isArray(progressEvent.failed) ? progressEvent.failed : [];
                const partial = Boolean(progressEvent.partial);
                setAllMindProgress((current) => current ? { ...current, participating: participatingModels, failed: failedModels, partial, complete: true } : current);
                setChats((current) => current.map((chat) => chat.id === chatId
                  ? { ...chat, messages: chat.messages.map((message, index) => index === chat.messages.length - 1 ? { ...message, allMind: true, allMindPartial: partial, participatingModels, failedModels } : message) }
                  : chat));
              }
              continue;
            }
            const delta = event.choices?.[0]?.delta?.content;
            if (typeof delta === "string") updateAnswer(answer + delta);
          } catch (parseError) {
            if (parseError instanceof SyntaxError) continue;
            throw parseError;
          }
        }
      }
      if (!answer) updateAnswer("I didn't receive a response. Please try again.");
    } catch (requestError) {
      if (requestError?.name !== "AbortError") {
        setError(requestError?.msg || requestError?.message || "Something went wrong. Please try again.");
        if (chatMode === "all-mind") setAllMindProgress((current) => current ? { ...current, synthesis: { status: "failed", detail: requestError?.message || "The ALL-MIND request failed." } } : current);
      } else if (chatMode === "all-mind") {
        setAllMindProgress((current) => current ? {
          ...current,
          statuses: Object.fromEntries(Object.entries(current.statuses).map(([id, detail]) => [id, ["pass1", "pass1_complete"].includes(detail.status) ? { ...detail, status: "canceled", detail: "Stopped by you" } : detail])),
          synthesis: ["running", "waiting", "discovering"].includes(current.synthesis.status) ? { ...current.synthesis, status: "canceled", detail: "Stopped by you" } : current.synthesis,
        } : current);
      }
      setChats((current) => current.map((chat) => chat.id === chatId
        ? { ...chat, messages: chat.messages.at(-1)?.content ? chat.messages : chat.messages.slice(0, -1) }
        : chat));
    } finally {
      requestLockRef.current = false;
      setIsPreparing(false);
      setIsStreaming(false);
      abortRef.current = null;
    }
  }, [activeId, attachments, chats, customInstructions, input, isStreaming, chatMode, model, projectFilter, supabaseClient, webSearch]);

  function toggleVoiceInput() {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
        setVoiceStatus("Voice input stopped.");
      } catch {
        recognitionRef.current = null;
        setIsListening(false);
        setVoiceStatus("Voice input could not stop cleanly. You can continue typing or reload the page.");
      }
      return;
    }
    if (!window.isSecureContext) {
      setVoiceStatus("Microphone access requires a secure HTTPS connection. Open Katfish over HTTPS and retry.");
      return;
    }
    const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!Recognition) {
      setVoiceStatus("Voice input isn’t supported in this browser. You can still type your message.");
      return;
    }
    let recognition;
    try {
      recognition = new Recognition();
    } catch {
      setVoiceStatus("Voice input is blocked by this browser. Try Chrome or Edge and allow microphone access.");
      return;
    }
    recognition.lang = navigator.language || "en-US";
    recognition.continuous = false;
    recognition.interimResults = false;
    recognition.onstart = () => {
      setIsListening(true);
      setVoiceStatus("Listening… Speak now. Your browser handles voice recognition.");
    };
    recognition.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript?.trim();
      if (transcript) {
        setInput((current) => `${current.trim()}${current.trim() ? " " : ""}${transcript}`);
        setVoiceStatus("Transcription added. Review it before sending.");
      }
    };
    recognition.onerror = (event) => {
      setIsListening(false);
      recognitionRef.current = null;
      if (event.error === "not-allowed" || event.error === "service-not-allowed") {
        setVoiceStatus("Microphone or speech permission was denied. Allow microphone access for this site in your browser settings, then retry.");
      } else if (event.error === "no-speech") {
        setVoiceStatus("No speech detected. Check your microphone, tap the mic, and try again.");
      } else if (event.error === "audio-capture") {
        setVoiceStatus("No microphone was detected. Connect or enable a microphone, then retry.");
      } else if (event.error === "network") {
        setVoiceStatus("Your browser’s speech service could not connect. In Brave, try lowering Shields for this site and reloading; if it still fails, try Chrome or Edge or check whether your network blocks speech services.");
      } else if (event.error === "language-not-supported") {
        setVoiceStatus(`Your browser’s speech service doesn’t support ${recognition.lang}. Try changing your browser language.`);
      } else if (event.error !== "aborted") {
        setVoiceStatus(`Voice input failed (${event.error || "unknown error"}). Check microphone permissions or try Chrome/Edge.`);
      }
    };
    recognition.onend = () => {
      recognitionRef.current = null;
      setIsListening(false);
    };
    recognitionRef.current = recognition;
    try {
      recognition.start();
      setIsListening(true);
      setVoiceStatus("Starting microphone…");
    } catch (startError) {
      recognitionRef.current = null;
      setIsListening(false);
      if (startError?.name === "NotAllowedError" || startError?.name === "SecurityError") {
        setVoiceStatus("Microphone access was blocked. Allow microphone access for this site in your browser settings, then retry.");
      } else if (startError?.name === "InvalidStateError") {
        setVoiceStatus("Voice input is already starting. Wait a moment and try again.");
      } else {
        setVoiceStatus(`Voice input couldn’t start${startError?.name ? ` (${startError.name})` : ""}. Check microphone access or try Chrome/Edge.`);
      }
    }
  }

  function toggleReadAloud(messageId, text) {
    if (!window.speechSynthesis || typeof window.SpeechSynthesisUtterance !== "function") {
      setVoiceStatus("Spoken replies aren’t supported in this browser.");
      return;
    }
    if (speakingMessageId === messageId) {
      window.speechSynthesis.cancel();
      speechUtteranceRef.current = null;
      setSpeakingMessageId(null);
      return;
    }
    window.speechSynthesis.cancel();
    const utterance = new window.SpeechSynthesisUtterance(text);
    utterance.lang = navigator.language || "en-US";
    utterance.onend = () => {
      if (speechUtteranceRef.current === utterance) {
        speechUtteranceRef.current = null;
        setSpeakingMessageId(null);
      }
    };
    utterance.onerror = () => {
      if (speechUtteranceRef.current === utterance) {
        speechUtteranceRef.current = null;
        setSpeakingMessageId(null);
        setVoiceStatus("Spoken reply stopped by the browser.");
      }
    };
    speechUtteranceRef.current = utterance;
    setSpeakingMessageId(messageId);
    setVoiceStatus("");
    window.speechSynthesis.speak(utterance);
  }

  function onSubmit(event) {
    event.preventDefault();
    sendMessage();
  }

  function onImageFilesSelected(event) {
    const files = Array.from(event.target.files || []);
    event.target.value = "";
    if (!files.length) return;
    if (files.some((file) => !ACCEPTED_IMAGE_TYPES.has(file.type))) {
      setError("Choose JPEG, PNG, WebP, or GIF images.");
      return;
    }
    if (attachments.length + files.length > MAX_IMAGE_COUNT) {
      setError(`Attach up to ${MAX_IMAGE_COUNT} images per message.`);
      return;
    }
    const totalBytes = attachments.reduce((total, attachment) => total + attachment.file.size, 0) + files.reduce((total, file) => total + file.size, 0);
    if (totalBytes > MAX_IMAGE_BYTES) {
      setError("Images must total 2 MB or less per message.");
      return;
    }
    const newAttachments = files.map((file) => {
      const previewUrl = URL.createObjectURL(file);
      attachmentUrlsRef.current.add(previewUrl);
      return { id: `${Date.now()}-${Math.random()}`, file, previewUrl };
    });
    setError("");
    setAttachments((current) => [...current, ...newAttachments]);
  }

  function removeImageAttachment(id) {
    const removed = attachments.find((attachment) => attachment.id === id);
    if (removed) {
      URL.revokeObjectURL(removed.previewUrl);
      attachmentUrlsRef.current.delete(removed.previewUrl);
    }
    setAttachments((current) => current.filter((attachment) => attachment.id !== id));
  }

  function selectChat(id) {
    if (isStreaming || isPreparing) return;
    setActiveId(id);
    setAllMindProgress(null);
    setProjectFilter(chats.find((chat) => chat.id === id)?.projectId || null);
    setError("");
    setSidebarOpen(false);
  }

  function showProject(projectId) {
    if (isPreparing || isStreaming) return;
    const nextProjectId = projectId || null;
    setProjectFilter(nextProjectId);
    const currentChat = chats.find((chat) => chat.id === activeId);
    if (nextProjectId && currentChat?.projectId !== nextProjectId) setActiveId(null);
  }

  async function createProject() {
    if (isPreparing || isStreaming) return;
    if (projects.length >= 20) {
      setChatSyncStatus("You can create up to 20 projects.");
      return;
    }
    const name = window.prompt("Name your project (up to 60 characters):")?.trim().slice(0, 60);
    if (!name) return;
    const id = window.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    const project = { id, name };
    if (authUser && supabaseClient) {
      try {
        const { error: projectError } = await supabaseClient.from("katfish_projects").insert({ user_id: authUser.id, id, name });
        if (projectError) {
          setChatSyncStatus(`Could not create project: ${projectError.message}`);
          return;
        }
      } catch (projectError) {
        setChatSyncStatus(`Could not create project: ${projectError?.message || "Check your connection and try again."}`);
        return;
      }
    }
    setProjects((current) => [...current, project].sort((a, b) => a.name.localeCompare(b.name)));
    setProjectFilter(id);
    setActiveId(null);
    setChatSyncStatus(authUser ? "Project saved to your account." : "Project saved on this device.");
  }

  async function deleteProject(projectId) {
    if (isPreparing || isStreaming) return;
    const project = projects.find((item) => item.id === projectId);
    if (!project || !window.confirm(`Delete the project “${project.name}”? Its chats will stay in All chats.`)) return;
    if (authUser && supabaseClient) {
      try {
        const { error: projectError } = await supabaseClient.from("katfish_projects").delete()
          .eq("user_id", authUser.id).eq("id", projectId);
        if (projectError) {
          setChatSyncStatus(`Could not delete project: ${projectError.message}`);
          return;
        }
      } catch (projectError) {
        setChatSyncStatus(`Could not delete project: ${projectError?.message || "Check your connection and try again."}`);
        return;
      }
    }
    setProjects((current) => current.filter((item) => item.id !== projectId));
    setChats((current) => current.map((chat) => chat.projectId === projectId ? { ...chat, projectId: null } : chat));
    if (projectFilter === projectId) setProjectFilter(null);
    setChatSyncStatus("Project deleted. Its chats are still available in All chats.");
  }

  function assignChatToProject(projectId) {
    if (!activeId || isPreparing || isStreaming) return;
    const normalized = projectId || null;
    setChats((current) => current.map((chat) => chat.id === activeId ? { ...chat, projectId: normalized, updatedAt: Date.now() } : chat));
    setProjectFilter(normalized);
    setChatSyncStatus(authUser ? "Chat moved to project." : "Chat moved to project on this device.");
  }

  function renameChat(id) {
    const chat = chats.find((item) => item.id === id);
    if (!chat) return;
    const title = window.prompt("Rename chat (up to 120 characters):", chat.title || "New chat")?.trim().slice(0, 120);
    if (!title || title === chat.title) return;
    setChats((current) => current.map((item) => item.id === id ? { ...item, title } : item));
    setChatSyncStatus(authUser ? "Chat renamed and syncing to your account." : "Chat renamed on this device.");
  }

  function exportActiveChat() {
    if (!activeChat) return;
    const title = activeChat.title || "New chat";
    const hasAttachments = messages.some((message) => message.attachments?.length);
    const lines = [`# ${title}`, "", `Exported from Katfish AI on ${new Date().toLocaleString()}`, ""];
    for (const message of messages) {
      lines.push(`## ${message.role === "user" ? "You" : "Katfish"}`, "");
      if (message.content) lines.push(message.content, "");
      if (message.attachments?.length) {
        lines.push("Attachments:", ...message.attachments.map((attachment) => `- ${attachment.name || "Image attachment"}`), "");
      }
      if (message.sources?.length) {
        lines.push("Sources:", ...message.sources.map((source) => `- [${source.title || source.url}](${source.url})`), "");
      }
    }
    if (hasAttachments) lines.push("---", "", "Note: Chat exports include attachment filenames only; original image files are not stored in chat history.", "");
    const blob = new Blob([lines.join("\n")], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    const filename = title.replace(/[^a-zA-Z0-9_-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80) || "katfish-chat";
    link.href = url;
    link.download = `${filename}.md`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function deleteChat(event, id) {
    event.stopPropagation();
    const deleted = chats.find((chat) => chat.id === id);
    setChats((current) => current.filter((chat) => chat.id !== id));
    if (activeId === id) setActiveId(null);
    if (authUser && supabaseClient) {
      try {
        const { error: deleteError } = await supabaseClient.from("katfish_chats").delete()
          .eq("user_id", authUser.id).eq("id", String(id));
        if (deleteError) throw deleteError;
        setChatSyncStatus("Chat deleted from your account.");
      } catch (deleteError) {
        if (deleted) setChats((current) => current.some((chat) => chat.id === id) ? current : [deleted, ...current]);
        setChatSyncStatus(`Could not delete chat: ${deleteError?.message || "Check your connection and try again."}`);
      }
    }
  }

  const displayModel = models.find((item) => item.id === model)?.name || "Free Model Router";
  const canAttachImages = chatMode !== "all-mind" && (model === "openrouter/free"
    ? models.some((item) => item.supportsImages)
    : models.some((item) => item.id === model && item.provider === "openrouter" && item.supportsImages));
  const query = modelQuery.trim().toLowerCase();
  const visibleModels = models.filter((item) => `${item.name} ${item.id}`.toLowerCase().includes(query));
  const visibleOpenRouterModels = visibleModels.filter((item) => item.provider !== "groq");
  const visibleGroqModels = visibleModels.filter((item) => item.provider === "groq");
  const freeModelCount = models.filter((item) => item.provider !== "groq" && item.id !== "openrouter/free").length;

  return (
    <main className={`app-shell ${chatMode === "all-mind" ? "app-shell-allmind" : ""}`}>
      {authOpen && <div className="modal-backdrop" onClick={() => setAuthOpen(false)}>
        <section className="feature-modal" role="dialog" aria-modal="true" aria-labelledby="auth-modal-title" onClick={(event) => event.stopPropagation()}>
          <button className="icon-button modal-close" aria-label="Close" onClick={() => setAuthOpen(false)}><Icon name="close" /></button>
          <span className="modal-eyebrow">YOUR KATFISH ACCOUNT</span>
          <h2 id="auth-modal-title">Sign in to your account</h2>
          {!supabaseClient
            ? <p className="modal-copy">Cloud memory needs Supabase settings. Add the public project URL and publishable key to your environment, then reload Katfish.</p>
            : authUser
              ? <p className="modal-copy">Signed in as {authUser.email}. Your saved memory is private to your account.</p>
              : <>
                <p className="modal-copy">Sign in to sync your saved chats and account memory across devices.</p>
                <button className="google-login-button" type="button" onClick={signInWithGoogle} disabled={authBusy}>
                  <span className="google-g" aria-hidden="true">G</span>{authBusy ? "Connecting…" : "Continue with Google"}
                </button>
                <div className="auth-divider"><span>or use email</span></div>
                <form className="feature-form" onSubmit={sendSignInLink}>
                  <label htmlFor="account-email">Email address</label>
                  <input id="account-email" type="email" autoComplete="email" required value={authEmail} onChange={(event) => setAuthEmail(event.target.value)} placeholder="you@example.com" />
                  <button className="modal-primary" type="submit" disabled={authBusy}>{authBusy ? "Working…" : "Email me a sign-in link"}</button>
                </form>
              </>}
          {authMessage && <p className="modal-status" role="status">{authMessage}</p>}
          <p className="modal-privacy">Memory stays in your account, is editable or deletable, and is sent to the selected model as chat context.</p>
        </section>
      </div>}
      {memoryOpen && authUser && <div className="modal-backdrop" onClick={() => setMemoryOpen(false)}>
        <section className="feature-modal memory-modal" role="dialog" aria-modal="true" aria-labelledby="memory-modal-title" onClick={(event) => event.stopPropagation()}>
          <button className="icon-button modal-close" aria-label="Close" onClick={() => setMemoryOpen(false)}><Icon name="close" /></button>
          <span className="modal-eyebrow">ACCOUNT MEMORY</span>
          <h2 id="memory-modal-title">What should Katfish remember?</h2>
          <p className="modal-copy">Add details and preferences to carry into future chats. This note is private to your account and is sent to the model when you chat.</p>
          <label className="memory-label" htmlFor="memory-note">Your memory <span>{memoryText.length}/4,000</span></label>
          <textarea id="memory-note" className="memory-textarea" maxLength={4000} value={memoryText} onChange={(event) => setMemoryText(event.target.value)} placeholder="For example: Call me Sam. I’m learning React. Prefer concise explanations with examples." disabled={memoryBusy} />
          {memoryStatus && <p className="modal-status" role="status">{memoryStatus}</p>}
          <div className="memory-actions">
            <button className="modal-secondary danger-action" type="button" onClick={clearMemory} disabled={memoryBusy || !memoryText}>Clear memory</button>
            <button className="modal-primary" type="button" onClick={saveMemory} disabled={memoryBusy}>{memoryBusy ? "Saving…" : "Save memory"}</button>
          </div>
          <button className="signout-inline" onClick={signOut} disabled={authBusy}>Sign out of {authUser.email}</button>
        </section>
      </div>}
      {instructionsOpen && <div className="modal-backdrop" onClick={() => setInstructionsOpen(false)}>
        <section className="feature-modal instructions-modal" role="dialog" aria-modal="true" aria-labelledby="instructions-modal-title" onClick={(event) => event.stopPropagation()}>
          <button className="icon-button modal-close" aria-label="Close" onClick={() => setInstructionsOpen(false)}><Icon name="close" /></button>
          <span className="modal-eyebrow">PERSONALIZE KATFISH</span>
          <h2 id="instructions-modal-title">Custom instructions</h2>
          <p className="modal-copy">Set response preferences that apply to your chats, such as tone, format, or how much detail you like.</p>
          <label className="memory-label" htmlFor="custom-instructions">Your instructions <span>{customInstructions.length}/2,000</span></label>
          <textarea id="custom-instructions" className="memory-textarea instructions-textarea" maxLength={2000} value={customInstructions} onChange={(event) => { setCustomInstructions(event.target.value); setInstructionsStatus(""); }} placeholder="For example: Keep answers concise, explain technical terms, and use examples when helpful." />
          {instructionsStatus && <p className="modal-status" role="status">{instructionsStatus}</p>}
          <div className="memory-actions">
            <button className="modal-secondary" type="button" onClick={clearCustomInstructions} disabled={!customInstructions}>Clear</button>
            <button className="modal-primary" type="button" onClick={saveCustomInstructions}>Save instructions</button>
          </div>
          <p className="modal-privacy">Saved only in this browser and included with chat requests. Don’t put secrets here.</p>
        </section>
      </div>}
      {sidebarOpen && <button className="mobile-scrim" aria-label="Close menu" onClick={() => setSidebarOpen(false)} />}
      <aside className={`sidebar ${sidebarOpen ? "sidebar-open" : ""}`}>
        <div className="brand-row">
          <div className="brand-mark"><Icon name="spark" size={21} /></div>
          <span className="brand-name">katfish<span>ai</span></span>
          <button className="icon-button mobile-close" aria-label="Close menu" onClick={() => setSidebarOpen(false)}><Icon name="close" /></button>
        </div>
        <button className="new-chat-button" onClick={startNewChat} aria-keyshortcuts="Control+K Meta+K" disabled={isPreparing || isStreaming}>
          <Icon name="plus" size={17} /><span>New chat</span><kbd>⌘/Ctrl K</kbd>
        </button>
        <div className="sidebar-label project-heading">PROJECTS <button type="button" className="new-project-button" onClick={createProject} aria-label="Create project" title="Create project"><Icon name="plus" size={14}/></button></div>
        <div className="project-list">
          <div className="project-nav-row"><button className={`project-nav ${projectFilter === null ? "project-nav-active" : ""}`} onClick={() => showProject(null)}><span className="project-symbol">▦</span><span>All chats</span></button></div>
          {projects.map((project) => <div className="project-nav-row" key={project.id}><button className={`project-nav ${projectFilter === project.id ? "project-nav-active" : ""}`} onClick={() => showProject(project.id)}><span className="project-symbol">▸</span><span className="project-nav-name">{project.name}</span><small>{chats.filter((chat) => chat.projectId === project.id).length}</small></button><button className="project-delete" aria-label={`Delete ${project.name}`} title={`Delete ${project.name}`} onClick={() => deleteProject(project.id)}><Icon name="trash" size={13}/></button></div>)}
        </div>
        <div className="sidebar-label">{projectFilter ? projects.find((project) => project.id === projectFilter)?.name : "YOUR CHATS"} <span>{visibleChats.length}</span></div>
        <label className="chat-search-wrap">
          <Icon name="search" size={14} />
          <input type="search" value={chatQuery} onChange={(event) => setChatQuery(event.target.value)} placeholder="Search chats and messages" aria-label="Search chats and messages" />
        </label>
        <div className="chat-list">
          {visibleChats.length === 0 ? <p className="empty-history">{normalizedChatQuery ? "No chats match your search." : projectFilter ? "No chats in this project yet." : "Your conversations will show up here."}</p> : visibleChats.map((chat) => (
            <div key={chat.id} className="history-row">
              <button className={`history-item ${activeId === chat.id ? "history-active" : ""}`} onClick={() => selectChat(chat.id)} disabled={isPreparing || isStreaming}>
                <Icon name="chat" size={16} /><span className="history-title">{chat.title}</span>
              </button>
              <div className="history-actions">
                <button type="button" className="history-action" aria-label={`Rename ${chat.title}`} title="Rename chat" onClick={() => renameChat(chat.id)} disabled={isPreparing}><Icon name="edit" size={13} /></button>
                <button type="button" className="history-action history-delete-action" aria-label={`Delete ${chat.title}`} title="Delete chat" onClick={(event) => deleteChat(event, chat.id)} disabled={isPreparing}><Icon name="trash" size={13} /></button>
              </div>
            </div>
          ))}
        </div>
        <div className="sidebar-bottom">
          {chatSyncStatus && <p className="chat-sync-status" role="status">{chatSyncStatus}</p>}
          <div className="connection-pill"><span className="connection-dot" /><span>Free OpenRouter · Groq free tier</span></div>
          <div className="user-card">
            <div className="avatar">{authUser?.email?.[0]?.toUpperCase() || "K"}</div>
            <div className="user-meta"><strong>{authUser?.email || "Your space"}</strong><span>{authUser ? "Cloud chats & memory" : "Personal assistant"}</span></div>
            {authUser
              ? <button className="account-action" onClick={() => { setMemoryStatus(""); setMemoryOpen(true); }}>Memory</button>
              : <button className="account-action" onClick={() => { setAuthMessage(""); setAuthOpen(true); }} disabled={!authReady}>{authReady ? (supabaseClient ? "Sign in" : "Memory") : "Loading…"}</button>}
          </div>
          {authUser && <button className="signout-button" onClick={signOut} disabled={authBusy}>Sign out</button>}
        </div>
      </aside>

      <section className="main-panel">
        <header className="topbar">
          <button className="icon-button mobile-menu" aria-label="Open menu" onClick={() => setSidebarOpen(true)}><Icon name="menu" /></button>
          <div className="top-context"><span className="context-dot" /> Your all-in-one assistant</div>
          <div className="top-actions">
            <button className="instructions-button" type="button" onClick={() => { setInstructionsStatus(""); setInstructionsOpen(true); }} aria-label="Open custom instructions" title="Custom instructions"><Icon name="settings" size={15}/><span>Instructions</span></button>
            <div className="mode-switch" role="group" aria-label="Chat mode">
              <button type="button" className={`mode-option ${chatMode === "standard" ? "mode-option-active" : ""}`} onClick={() => { setChatMode("standard"); setAllMindProgress(null); }} disabled={isPreparing || isStreaming}>Chat</button>
              <button type="button" className={`mode-option mode-option-allmind ${chatMode === "all-mind" ? "mode-option-active" : ""}`} onClick={() => setChatMode("all-mind")} disabled={isPreparing || isStreaming} title={`Consult all ${models.filter((item) => item.id !== "openrouter/free").length} listed free models. Two reasoning passes; provider rate-limit and tool-format retries may add calls.`}>ALL-MIND <span>{models.filter((item) => item.id !== "openrouter/free").length}</span></button>
            </div>
            <div className="model-wrap">
              <button className="model-button" onClick={() => setModelsOpen((open) => !open)} aria-expanded={modelsOpen}>
                <span className="model-spark"><Icon name="spark" size={14} /></span><span className="model-name">{displayModel}</span><Icon name="down" size={14} />
              </button>
              {modelsOpen && <>
                <button className="click-away" aria-label="Close model menu" onClick={() => setModelsOpen(false)} />
                <div className="model-menu">
                  <input className="model-search" type="search" value={modelQuery} onChange={(event) => setModelQuery(event.target.value)} placeholder="Search model names…" aria-label="Search models" />
                  <p className="model-menu-label">OPENROUTER FREE MODELS · {freeModelCount}</p>
                  {visibleOpenRouterModels.map((item) => <button key={item.id} className={`model-option ${model === item.id ? "model-selected" : ""}`} onClick={() => { setModel(item.id); setModelsOpen(false); setModelQuery(""); }}><span>{item.name}</span><small>{item.id === "openrouter/free" ? "Automatically picks from free models only" : item.id}{item.supportsImages ? " · Vision" : ""}</small></button>)}
                  {!models.some((item) => item.provider !== "groq") && <p className="models-hint">OpenRouter's free model catalog is unavailable right now. The free router can still be selected.</p>}
                  {!!visibleGroqModels.length && <>
                    <p className="model-menu-label groq-label">GROQ FREE-TIER MODELS · {visibleGroqModels.length}</p>
                    {visibleGroqModels.map((item) => <button key={item.id} className={`model-option ${model === item.id ? "model-selected" : ""}`} onClick={() => { setModel(item.id); setModelsOpen(false); setModelQuery(""); }}><span>{item.name}</span><small>{item.upstreamId}</small></button>)}
                    <p className="models-hint">Groq free-tier limits apply. Requests stop on errors; Katfish never falls back to a paid provider.</p>
                  </>}
                  {!!models.length && !visibleModels.length && <p className="models-hint">No models match that search.</p>}
                  <p className="models-hint">Free endpoints can be rate-limited or temporarily unavailable.</p>
                </div>
              </>}
            </div>
            <button className="header-new-chat" onClick={startNewChat} disabled={isPreparing || isStreaming}><Icon name="plus" size={16} /><span>New chat</span></button>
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
              <div className="conversation-heading"><div><span className="conversation-label">{activeChat?.projectId ? projects.find((project) => project.id === activeChat.projectId)?.name || "PROJECT" : "YOUR CONVERSATION"}</span><h2>{activeChat?.title || "New chat"}</h2></div><div className="conversation-heading-actions">{activeChat && <><button type="button" className="export-chat-button" onClick={exportActiveChat} disabled={isPreparing || isStreaming} aria-label="Export chat as Markdown" title="Download this conversation as a Markdown file"><Icon name="download" size={14}/><span>Export</span></button><select className="chat-project-select" aria-label="Move chat to project" disabled={isPreparing || isStreaming} value={activeChat.projectId || ""} onChange={(event) => assignChatToProject(event.target.value)}><option value="">No project</option>{projects.map((project) => <option value={project.id} key={project.id}>{project.name}</option>)}</select></>}<span className="model-caption"><span className="connection-dot" /> {chatMode === "all-mind" ? `ALL-MIND · ${allMindProgress?.models.length || models.filter((item) => item.id !== "openrouter/free").length} models` : displayModel}</span></div></div>
              {allMindProgress && chatMode === "all-mind" && <section className="all-mind-dashboard" aria-live="polite" aria-label="ALL-MIND model progress">
                <div className="all-mind-dashboard-head"><div><span className="all-mind-kicker">MULTI-MODEL REASONING</span><h3>ALL-MIND <span className="all-mind-live-dot" /></h3></div><span className="all-mind-count">{allMindProgress.models.length ? `${Object.values(allMindProgress.statuses).filter((item) => item.status === "complete").length} / ${allMindProgress.models.length} chains complete` : "Discovering configured models…"}</span></div>
                {allMindProgress.models.length > 0 && <div className="all-mind-stage-summary"><span>Independent: {Object.values(allMindProgress.statuses).filter((item) => ["pass1_complete", "pass2", "complete"].includes(item.status)).length}/{allMindProgress.models.length}</span><span>Critique + revision: {Object.values(allMindProgress.statuses).filter((item) => item.status === "complete").length}/{allMindProgress.models.length}</span><span>Active: {Object.values(allMindProgress.statuses).filter((item) => ["pass1", "pass2"].includes(item.status)).length}</span><span>Incomplete: {Object.values(allMindProgress.statuses).filter((item) => item.status === "failed" || item.status === "canceled").length}</span></div>}
                {allMindProgress.models.length > 0 && <div className="all-mind-model-grid">{allMindProgress.models.map((item) => {
                  const detail = allMindProgress.statuses[item.id] || { status: "waiting" };
                  const labels = { waiting: "Waiting", pass1: "Independent pass", pass1_complete: "Pass one done", pass2: "Critique + revision pass", complete: "Critique + revision done", failed: "Incomplete", canceled: "Stopped" };
                  return <div className={`all-mind-model-card status-${detail.status}`} key={item.id}><span className="all-mind-model-indicator"/><span className="all-mind-model-copy"><strong>{item.name}</strong><small>{item.provider} · {labels[detail.status] || detail.status}{detail.detail ? ` · ${detail.detail}` : ""}</small></span></div>;
                })}</div>}
                <div className="all-mind-synthesis"><span className={`synthesis-indicator synthesis-${allMindProgress.synthesis.status}`} />Synthesis: {allMindProgress.synthesis.status === "complete" ? `complete${allMindProgress.synthesis.model ? ` · ${allMindProgress.synthesis.model}` : ""}` : allMindProgress.synthesis.status === "partial" ? `partial · ${allMindProgress.synthesis.detail || "based on independent answers only"}` : allMindProgress.synthesis.status === "running" ? `running${allMindProgress.synthesis.model ? ` · ${allMindProgress.synthesis.model}` : ""}` : allMindProgress.synthesis.status === "failed" ? `failed · ${allMindProgress.synthesis.detail || ""}` : allMindProgress.synthesis.status === "waiting" ? "waiting for complete model chains" : allMindProgress.synthesis.status}</div>
                {allMindProgress.failed.length > 0 && <p className="all-mind-disclosure">Incomplete participation: {allMindProgress.failed.map((item) => item.name).join(", ")}</p>}
                <p className="all-mind-footnote">Eligible models are currently listed as zero-price and text-capable by the provider catalog; free endpoints can still be degraded or rate-limited. Calls are limited to two at a time; a short Retry-After retry, required answer format, or one transient synthesis failover may add calls. Search is optional; without it, peer critique is not independent fact verification.</p>
              </section>}
              {messages.map((message, index) => <article className={`message-row ${message.role === "user" ? "user-row" : "assistant-row"}`} key={`${activeId}-${index}`}>
                {message.role === "assistant" && <div className="message-avatar"><Icon name="spark" size={17} /></div>}
                <div className="message-content"><span className="message-author">{message.role === "user" ? "You" : "Katfish"}{message.webSearch && <span className="searched-badge">· Web search</span>}</span><div className={`message-text ${message.role === "assistant" ? "assistant-markdown" : ""}`}>{message.content ? message.role === "assistant" ? <ReactMarkdown remarkPlugins={[remarkGfm]} components={{ a: ({ children, href }) => <a href={href} target="_blank" rel="noreferrer">{children}</a>, img: ({ alt }) => <span className="markdown-image-alt">[Image: {alt || "external image"}]</span> }}>{message.content}</ReactMarkdown> : message.content : isStreaming && index === messages.length - 1 ? <span className="typing-dots"><i/><i/><i/></span> : ""}</div>{message.role === "assistant" && message.allMind && <div className="all-mind-message-meta"><strong>ALL-MIND participation</strong><span>{message.allMindPartial ? "Partial synthesis · based on independent answers only" : `${message.participatingModels?.length || 0} completed${message.failedModels?.length ? ` · ${message.failedModels.length} incomplete` : " · no incomplete chains"}`}</span><div>{(message.participatingModels || []).map((participant) => <small key={participant.id}>{participant.name}</small>)}{(message.failedModels || []).map((participant) => <small className="all-mind-message-failed" key={participant.id}>{participant.name} · incomplete</small>)}</div></div>}{message.role === "assistant" && message.content && <button type="button" className={`speak-button ${speakingMessageId === `${activeId}-${index}` ? "speak-button-active" : ""}`} onClick={() => toggleReadAloud(`${activeId}-${index}`, message.content)} aria-label={speakingMessageId === `${activeId}-${index}` ? "Stop spoken reply" : "Read reply aloud"}><Icon name="volume" size={14}/><span>{speakingMessageId === `${activeId}-${index}` ? "Stop" : "Read aloud"}</span></button>}{message.role === "assistant" && message.sources?.length > 0 && <div className="source-list"><span className="source-list-label">SOURCES</span>{message.sources.map((source, sourceIndex) => <a className="source-card" key={`${source.url}-${sourceIndex}`} href={source.url} target="_blank" rel="noreferrer"><span className="source-number">{sourceIndex + 1}</span><span className="source-info"><strong>{source.title}</strong><small>{source.url.replace(/^https?:\/\//, "").split("/")[0]}</small></span><Icon name="arrow" size={13} /></a>)}</div>}</div>
                {message.role === "user" && <div className="user-message-avatar">Y</div>}
              </article>)}
              <div ref={endRef} />
            </div>
          )}
        </div>

        <div className="composer-area">
          {error && <div className="error-banner"><span>{error}</span><button onClick={() => setError("")}>Dismiss</button></div>}
          <form className="composer" onSubmit={onSubmit}>
            <input ref={imageInputRef} className="hidden-file-input" type="file" accept="image/jpeg,image/png,image/webp,image/gif" multiple onChange={onImageFilesSelected} aria-label="Choose images to attach" />
            {attachments.length > 0 && <div className="image-attachment-strip">{attachments.map((attachment) => <div className="image-attachment-chip" key={attachment.id}><img src={attachment.previewUrl} alt=""/><span title={attachment.file.name}>{attachment.file.name}</span><button type="button" onClick={() => removeImageAttachment(attachment.id)} disabled={isPreparing || isStreaming} aria-label={`Remove ${attachment.file.name}`}><Icon name="close" size={13}/></button></div>)}</div>}
            <textarea ref={textareaRef} value={input} onChange={(event) => setInput(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); onSubmit(event); } }} placeholder="Ask anything, or just start typing…" rows={1} maxLength={20000} disabled={isPreparing} aria-label="Message Katfish" />
            <div className="composer-footer"><div className="composer-tools"><button type="button" className={`voice-toggle ${isListening ? "voice-toggle-active" : ""}`} onClick={toggleVoiceInput} disabled={isPreparing || isStreaming} aria-pressed={isListening} aria-label={isListening ? "Stop voice input" : "Start voice input"} title="Voice input uses your browser’s speech recognition; audio may be processed by your browser provider."><Icon name="mic" size={15}/></button><button type="button" className="image-upload-toggle" onClick={() => imageInputRef.current?.click()} disabled={!canAttachImages || isPreparing || isStreaming} title={chatMode === "all-mind" ? "Images are not yet supported in ALL-MIND" : canAttachImages ? "Attach up to three images" : "Choose an OpenRouter model marked Vision first"} aria-label="Attach images"><Icon name="paperclip" size={15}/></button><button type="button" className={`search-toggle ${webSearch ? "search-toggle-active" : ""}`} onClick={() => setWebSearch((enabled) => !enabled)} disabled={isPreparing} aria-pressed={webSearch} title={webSearch ? "Turn web search off" : "Search the web for this question"}><Icon name="globe" size={14} /><span>Search</span></button><span className="composer-hint"><span className="hint-spark">✦</span> Curious minds welcome <span className="shortcut-hint">↵ to send · shift + ↵ for a new line</span></span></div>
              {isStreaming ? <button type="button" className="send-button stop-button" onClick={() => abortRef.current?.abort()} aria-label="Stop generating"><span className="stop-square" /></button> : <button type="submit" className="send-button" disabled={isPreparing || (!input.trim() && !attachments.length)} aria-label="Send message"><Icon name="send" size={17} /></button>}
            </div>
          </form>
          {voiceStatus && <p className={`voice-status ${isListening ? "voice-status-listening" : ""}`} role="status" aria-live="polite">{voiceStatus}</p>}
          <p className="disclaimer">Katfish can make mistakes. Check important information. <span>·</span> Free-model limits and availability can vary.</p>
        </div>
      </section>
    </main>
  );
}
