import { useEffect, useRef, useState } from "react";
import { MessageCircle, Send, X } from "lucide-react";
import "./CustomerSupportChat.css";

const WELCOME_MESSAGE =
  "Hello! Welcome to Maritime Brokerage Support. How can I help you?";
const CONNECTION_ERROR =
  "Unable to reach customer support right now. Please try again shortly.";

export default function CustomerSupportChat({ apiUrl, accessToken }) {
  const [isOpen, setIsOpen] = useState(false);
  const [messages, setMessages] = useState([
    { id: 0, sender: "support", text: WELCOME_MESSAGE }
  ]);
  const [draft, setDraft] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const inputRef = useRef(null);
  const messageListRef = useRef(null);
  const nextMessageId = useRef(1);

  useEffect(() => {
    if (isOpen) inputRef.current?.focus();
  }, [isOpen]);

  useEffect(() => {
    messageListRef.current?.scrollTo({
      top: messageListRef.current.scrollHeight,
      behavior: "smooth"
    });
  }, [messages, isLoading]);

  function appendMessage(sender, text) {
    const id = nextMessageId.current;
    nextMessageId.current += 1;
    setMessages(previous => [...previous, { id, sender, text }]);
  }

  async function handleSubmit(event) {
    event.preventDefault();
    const question = draft.trim();
    if (!question || isLoading) return;

    appendMessage("customer", question);
    setDraft("");
    setIsLoading(true);

    try {
      const response = await fetch(`${apiUrl}/api/chatbot/message`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`
        },
        body: JSON.stringify({ message: question })
      });
      const data = await response.json();

      if (!response.ok || typeof data.response !== "string") {
        throw new Error("Chatbot request failed.");
      }

      appendMessage("support", data.response);
    } catch {
      appendMessage("support", CONNECTION_ERROR);
    } finally {
      setIsLoading(false);
    }
  }

  return (
    <div className="customer-chat">
      {isOpen && (
        <section
          className="customer-chat__window"
          role="dialog"
          aria-label="Maritime Brokerage Support chat"
          aria-modal="false"
        >
          <header className="customer-chat__header">
            <div className="customer-chat__brand">
              <span className="customer-chat__brand-icon" aria-hidden="true">
                <MessageCircle size={18} />
              </span>
              <div>
                <h2>Maritime Support</h2>
                <p>Platform FAQs</p>
              </div>
            </div>
            <button
              type="button"
              className="customer-chat__close"
              aria-label="Minimize chat"
              onClick={() => setIsOpen(false)}
            >
              <X size={19} />
            </button>
          </header>

          <div
            className="customer-chat__messages"
            ref={messageListRef}
            role="log"
            aria-live="polite"
            aria-relevant="additions"
          >
            {messages.map(message => (
              <div
                className={`customer-chat__message customer-chat__message--${message.sender}`}
                key={message.id}
              >
                <span className="customer-chat__sender">
                  {message.sender === "customer" ? "You" : "Support"}
                </span>
                <p>{message.text}</p>
              </div>
            ))}
            {isLoading && (
              <p className="customer-chat__loading" role="status">
                Support is preparing a response...
              </p>
            )}
          </div>

          <form className="customer-chat__composer" onSubmit={handleSubmit}>
            <input
              ref={inputRef}
              type="text"
              value={draft}
              maxLength={500}
              placeholder="Type your question..."
              aria-label="Type your question"
              onChange={event => setDraft(event.target.value)}
              disabled={isLoading}
            />
            <button
              type="submit"
              aria-label="Send message"
              disabled={isLoading || !draft.trim()}
            >
              <Send size={17} />
              <span>Send</span>
            </button>
          </form>
        </section>
      )}

      <button
        type="button"
        className="customer-chat__launcher"
        aria-label={isOpen ? "Chat open" : "Open customer support chat"}
        aria-expanded={isOpen}
        onClick={() => setIsOpen(value => !value)}
      >
        {isOpen ? <X size={23} /> : <MessageCircle size={25} />}
      </button>
    </div>
  );
}
