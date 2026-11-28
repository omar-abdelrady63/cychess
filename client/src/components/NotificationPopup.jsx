import { useNavigate } from 'react-router-dom';
import { useNotifications } from '../context/NotificationContext';
import { X } from 'lucide-react';
import './NotificationPopup.css';

const NotificationPopup = () => {
    const { popupQueue, removePopup } = useNotifications();
    const navigate = useNavigate();

    if (popupQueue.length === 0) return null;

    return (
        <div className="notification-popup-container" aria-live="polite">
            {popupQueue.map((notification) => {
                const id = notification.id || notification._id;
                return (
                    <div
                        key={id}
                        role="status"
                        className={`notification-popup ${notification.type === 'game_invite' ? 'invite' : ''}`}
                    >
                        <div className="notification-popup-header">
                            <strong>{notification.title}</strong>
                            <button
                                type="button"
                                className="notification-close"
                                onClick={(e) => {
                                    e.stopPropagation();
                                    removePopup(id);
                                }}
                                aria-label="Dismiss notification"
                            >
                                <X size={16} aria-hidden="true" />
                            </button>
                        </div>
                        <div className="notification-popup-message">
                            {notification.message}
                        </div>
                        {notification.type === 'system' && notification.data?.url && (
                            <button
                                type="button"
                                className="btn-primary w-full mt-2 min-h-[34px] py-1 text-xs"
                                onClick={() => {
                                    removePopup(id);
                                    navigate(notification.data.url);
                                }}
                            >
                                Choose gender
                            </button>
                        )}
                    </div>
                );
            })}
        </div>
    );
};

export default NotificationPopup;
