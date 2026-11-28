import { useEffect, useRef, useState } from 'react';
import LoginRequiredModal from './LoginRequiredModal';
import { MessageSquare, Send, Info } from 'lucide-react';
import '../styles/ChatBox.css';

const ChatBox = ({ messages, onSendMessage, isSpectator, currentUser }) => {
    const messagesEndRef = useRef(null);
    const inputRef = useRef(null);
    const [showLoginModal, setShowLoginModal] = useState(false);

    useEffect(() => {
        messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }, [messages]);

    const handleSubmit = (e) => {
        e.preventDefault();
        if (currentUser?.isGuest) {
            setShowLoginModal(true);
            return;
        }
        const message = inputRef.current.value.trim();
        if (message && !isSpectator) {
            onSendMessage(message);
            inputRef.current.value = '';
        }
    };

    const formatTime = (timestamp) => {
        const date = new Date(timestamp);
        const hours = date.getHours().toString().padStart(2, '0');
        const minutes = date.getMinutes().toString().padStart(2, '0');
        return `${hours}:${minutes}`;
    };

    return (
        <div className="chat-box">
            <div className="chat-header">
                <MessageSquare size={16} aria-hidden="true" />
                <h3>Match Chat</h3>
            </div>

            <div className="chat-messages">
                {messages.length === 0 ? (
                    <div className="chat-empty">
                        <MessageSquare size={22} aria-hidden="true" className="opacity-50" />
                        <p>No messages yet</p>
                    </div>
                ) : (
                    messages.map((msg, index) =>
                        msg.type === 'system' ? (
                            <div key={index} className="chat-message system">
                                <span className="system-text">
                                    <Info size={13} aria-hidden="true" />
                                    {msg.text}
                                </span>
                                <span className="message-time">{formatTime(msg.timestamp)}</span>
                            </div>
                        ) : (
                            <div
                                key={index}
                                className={`chat-message ${
                                    msg.senderId === currentUser?.id || msg.senderId === currentUser?._id ? 'own' : 'other'
                                }`}
                            >
                                <div className="message-content">
                                    <span className="message-sender">{msg.senderName}</span>
                                    <span className="message-text">{msg.text}</span>
                                </div>
                                <span className="message-time">{formatTime(msg.timestamp)}</span>
                            </div>
                        )
                    )
                )}
                <div ref={messagesEndRef} />
            </div>

            <form onSubmit={handleSubmit} className="chat-input-form">
                <label htmlFor="match-chat-input" className="sr-only">Chat message</label>
                <input
                    id="match-chat-input"
                    ref={inputRef}
                    type="text"
                    placeholder={isSpectator ? 'Spectators cannot send messages' : 'Send a message…'}
                    disabled={isSpectator}
                    className="chat-input"
                    maxLength={200}
                />
                <button
                    type="submit"
                    disabled={isSpectator}
                    className="chat-send-btn"
                    aria-label="Send message"
                    title={isSpectator ? 'Spectators cannot send messages' : 'Send message'}
                >
                    <Send size={15} aria-hidden="true" />
                </button>
            </form>

            <LoginRequiredModal
                isOpen={showLoginModal}
                onClose={() => setShowLoginModal(false)}
                message="Sign in to chat with other players."
                actionLabel="Sign in to chat"
            />
        </div>
    );
};

export default ChatBox;
