import { createContext, useContext, useEffect, useState } from "react";

const backendUrl = import.meta.env.VITE_API_URL || "http://localhost:3000";

const ChatContext = createContext();

export const ChatProvider = ({ children }) => {
  const [messages, setMessages] = useState([]);
  const [message, setMessage] = useState();
  const [loading, setLoading] = useState(false);
  const [cameraZoomed, setCameraZoomed] = useState(true);

  // 🆕 Store all past messages (user + bot)
  const [history, setHistory] = useState([]);

  const chat = async (text) => {
    // Add the user message to history immediately
    setHistory((prev) => [...prev, { sender: "user", text }]);
    setLoading(true);

    try {
      const res = await fetch(`${backendUrl}/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: text }),
      });

      // Try to parse JSON robustly
      let payload = {};
      try {
        payload = await res.json();
      } catch (e) {
        console.warn("⚠️ Failed to parse JSON from /chat:", e);
        payload = {};
      }

      // Normalize to an array of messages
      // Accept shapes: { messages: [...] } OR [...] OR { data: [...] }
      let resp = [];
      if (Array.isArray(payload?.messages)) resp = payload.messages;
      else if (Array.isArray(payload?.data)) resp = payload.data;
      else if (Array.isArray(payload)) resp = payload;

      // If still empty, synthesize a safe fallback (never crash the UI)
      if (!Array.isArray(resp) || resp.length === 0) {
        resp = [
          {
            text:
              "I'm sorry, I don’t have enough verified information to answer that precisely.",
          },
        ];
      }

      // Append to message queue
      setMessages((prev) => [...prev, ...resp]);

      // Add each bot reply to history
      resp.forEach((r) =>
        setHistory((prev) => [...prev, { sender: "bot", text: r?.text ?? "" }])
      );
    } catch (err) {
      console.error("❌ /chat failed:", err);

      // Absolute fallback on network/unknown errors
      const fallback = [
        {
          text:
            "I'm sorry, I couldn’t process that just now. Please try again.",
        },
      ];
      setMessages((prev) => [...prev, ...fallback]);
      setHistory((prev) => [...prev, { sender: "bot", text: fallback[0].text }]);
    } finally {
      setLoading(false);
    }
  };

  const onMessagePlayed = () => {
    setMessages((msgs) => msgs.slice(1));
  };

  useEffect(() => {
    if (messages.length > 0) {
      setMessage(messages[0]);
    } else {
      setMessage(null);
    }
  }, [messages]);

  return (
    <ChatContext.Provider
      value={{
        chat,
        message,
        onMessagePlayed,
        loading,
        cameraZoomed,
        setCameraZoomed,
        history, // ✅ make history available
      }}
    >
      {children}
    </ChatContext.Provider>
  );
};

export const useChat = () => {
  const context = useContext(ChatContext);
  if (!context) {
    throw new Error("useChat must be used within a ChatProvider");
  }
  return context;
};
