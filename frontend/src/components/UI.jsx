import { useRef, useState, useEffect } from "react";
import { useChat } from "../hooks/useChat";
import { motion, AnimatePresence } from "framer-motion";

export const UI = ({ hidden, ...props }) => {
  const input = useRef();
  const {
    chat,
    loading,
    cameraZoomed,
    setCameraZoomed,
    message,
    history,
  } = useChat();

  const [listening, setListening] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const recognitionRef = useRef(null);
  const bottomRef = useRef(null);

  // Auto-scroll chat history to bottom
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [history]);

  // Speech recognition
  const startListening = () => {
    if (!("webkitSpeechRecognition" in window || "SpeechRecognition" in window)) {
      alert("Speech recognition not supported in this browser.");
      return;
    }

    const SpeechRecognition =
      window.SpeechRecognition || window.webkitSpeechRecognition;
    const recognition = new SpeechRecognition();
    recognition.lang = "en-US";
    recognition.continuous = false;
    recognition.interimResults = false;

    recognition.onstart = () => setListening(true);
    recognition.onend = () => setListening(false);
    recognition.onresult = (event) => {
      const transcript = event.results[0][0].transcript;
      input.current.value = transcript;
      sendMessage();
    };

    recognitionRef.current = recognition;
    recognition.start();
  };

  const stopListening = () => {
    if (recognitionRef.current) {
      recognitionRef.current.stop();
      setListening(false);
    }
  };

  const toggleListening = () => {
    listening ? stopListening() : startListening();
  };

  const sendMessage = () => {
    const text = input.current.value;
    if (!loading && !message && text.trim() !== "") {
      chat(text);
      input.current.value = "";
    }
  };

  if (hidden) return null;

  return (
    <div className="fixed inset-0 z-10 pointer-events-none">
      {/* Top-left: Header + dropdown toggle + history (doesn't push anything) */}
      <div className="absolute top-4 left-4 pointer-events-auto">
        <div className="backdrop-blur-md bg-white bg-opacity-50 p-4 rounded-xl w-[380px] shadow-lg relative">
          {/* Header */}
          <div className="flex justify-between items-center">
            <div>
              <h1 className="font-black text-xl text-black">
                Ryan – DADE Virtual Assistant
              </h1>
              <p className="font-black text-md text-gray-700">
                Here to help you anytime 💬
              </p>
            </div>

            {/* Dropdown Toggle */}
            <button
              onClick={() => setShowHistory(!showHistory)}
              className="p-2 rounded-md hover:bg-gray-200 transition"
              title={showHistory ? "Hide chat history" : "Show chat history"}
            >
              <motion.svg
                xmlns="http://www.w3.org/2000/svg"
                fill="none"
                viewBox="0 0 24 24"
                strokeWidth={2}
                stroke="black"
                className="w-5 h-5"
                animate={{ rotate: showHistory ? 180 : 0 }}
                transition={{ duration: 0.25 }}
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M19 9l-7 7-7-7"
                />
              </motion.svg>
            </button>
          </div>

          {/* Animated Chat History Dropdown */}
          <AnimatePresence initial={false}>
            {showHistory && (
              <motion.div
                key="history-panel"
                initial={{ opacity: 0, height: 0, y: -10 }}
                animate={{ opacity: 1, height: "auto", y: 0 }}
                exit={{ opacity: 0, height: 0, y: -10 }}
                transition={{ duration: 0.35, ease: "easeInOut" }}
                className="mt-4 overflow-y-auto bg-white bg-opacity-80 rounded-lg p-3 space-y-3 shadow-inner border border-gray-200"
                style={{
                  maxHeight: "70vh",
                  scrollbarWidth: "thin",
                  scrollbarColor: "black #E5E7EB", // black thumb
                }}
              >
                {history.map((msg, i) => (
                  <motion.div
                    key={i}
                    initial={{ opacity: 0, y: 5 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.2 }}
                    className={`p-3 rounded-lg text-sm leading-snug ${
                      msg.sender === "user"
                        ? "bg-blue-100 text-gray-900 self-end"
                        : "bg-gray-100 text-gray-900 self-start"
                    }`}
                  >
                    <p className="font-semibold text-xs mb-1 text-gray-600">
                      {msg.sender === "user" ? "You:" : "Ryan:"}
                    </p>
                    <p className="text-[15px]">{msg.text}</p>
                  </motion.div>
                ))}
                <div ref={bottomRef} />
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>

      {/* Center-right: Zoom + Green Screen buttons (fixed, unaffected by dropdown) */}
      <div className="absolute right-4 top-1/2 -translate-y-1/2 flex flex-col items-end gap-4 pointer-events-auto">
        {/* Zoom Button */}
        <button
          onClick={() => setCameraZoomed(!cameraZoomed)}
          className="bg-black hover:bg-gray-800 text-white p-4 rounded-md"
        >
          {cameraZoomed ? (
            <svg
              xmlns="http://www.w3.org/2000/svg"
              fill="none"
              viewBox="0 0 24 24"
              strokeWidth={1.5}
              stroke="currentColor"
              className="w-6 h-6"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M21 21l-5.197-5.197m0 0A7.5 7.5 0 105.196 5.196a7.5 7.5 0 0010.607 10.607zM13.5 10.5h-6"
              />
            </svg>
          ) : (
            <svg
              xmlns="http://www.w3.org/2000/svg"
              fill="none"
              viewBox="0 0 24 24"
              strokeWidth={1.5}
              stroke="currentColor"
              className="w-6 h-6"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M21 21l-5.197-5.197m0 0A7.5 7.5 0 105.196 5.196a7.5 7.5 0 0010.607 10.607zM10.5 7.5v6m3-3h-6"
              />
            </svg>
          )}
        </button>

        {/* Green Screen Toggle */}
        <button
          onClick={() => {
            const body = document.querySelector("body");
            body.classList.toggle("greenScreen");
          }}
          className="bg-black hover:bg-gray-800 text-white p-4 rounded-md"
        >
          <svg
            xmlns="http://www.w3.org/2000/svg"
            fill="none"
            viewBox="0 0 24 24"
            strokeWidth={1.5}
            stroke="currentColor"
            className="w-6 h-6"
          >
            <path
              strokeLinecap="round"
              d="M15.75 10.5l4.72-4.72a.75.75 0 011.28.53v11.38a.75.75 0 01-1.28.53l-4.72-4.72M4.5 18.75h9a2.25 2.25 0 002.25-2.25v-9a2.25 2.25 0 00-2.25-2.25h-9A2.25 2.25 0 002.25 7.5v9a2.25 2.25 0 002.25 2.25z"
            />
          </svg>
        </button>
      </div>

      {/* Bottom-center: Message input + mic + send */}
      <div className="absolute bottom-4 left-1/2 -translate-x-1/2 flex items-center gap-2 max-w-screen-sm w-full pointer-events-auto">
        <input
          className="w-full placeholder:text-gray-800 placeholder:italic p-4 rounded-md bg-opacity-50 bg-white backdrop-blur-md"
          placeholder="Type a message or use voice..."
          ref={input}
          onKeyDown={(e) => e.key === "Enter" && sendMessage()}
        />

        {/* Mic */}
        <button
          onClick={toggleListening}
          className={`p-4 rounded-md ${
            listening
              ? "bg-red-600 hover:bg-red-700"
              : "bg-black hover:bg-gray-800"
          } text-white`}
        >
          <svg
            xmlns="http://www.w3.org/2000/svg"
            fill={listening ? "white" : "none"}
            viewBox="0 0 24 24"
            strokeWidth={1.5}
            stroke="currentColor"
            className="w-6 h-6"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M12 18.75v2.25m0-2.25a6.75 6.75 0 006.75-6.75v-1.5m-13.5 0v1.5a6.75 6.75 0 006.75 6.75m0-15.75v9m0-9a2.25 2.25 0 012.25 2.25v4.5a2.25 2.25 0 01-4.5 0v-4.5A2.25 2.25 0 0112 3.75z"
            />
          </svg>
        </button>

        {/* Send */}
        <button
          disabled={loading || message}
          onClick={sendMessage}
          className={`bg-black hover:bg-gray-800 text-white p-4 px-10 font-semibold uppercase rounded-md ${
            loading || message ? "cursor-not-allowed opacity-30" : ""
          }`}
        >
          Send
        </button>
      </div>
    </div>
  );
};
