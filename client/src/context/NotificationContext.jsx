import { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useSocket } from './SocketContext';
import { useAuth } from './AuthContext';
import { api } from '../config/api';

const NotificationContext = createContext();

export const useNotifications = () => {
    const ctx = useContext(NotificationContext);
    if (!ctx) {
        throw new Error('useNotifications must be used within NotificationProvider');
    }
    return ctx;
};

export const NotificationProvider = ({ children }) => {
    const { user } = useAuth();
    const { socket } = useSocket();
    const navigate = useNavigate();
    const [notifications, setNotifications] = useState([]);
    const [unreadCount, setUnreadCount] = useState(0);
    const [popupQueue, setPopupQueue] = useState([]);
    const shownSystemIdsRef = useRef(new Set());

    const fetchNotifications = useCallback(async () => {
        if (!user || user.isGuest) return;
        try {
            const { data } = await api.get('/api/notifications');
            const list = (data.notifications || []).map((n) => ({
                ...n,
                id: n.id || n._id?.toString?.() || n._id,
            }));
            setNotifications(list);
            setUnreadCount(data.unread_count ?? 0);

            const unreadSystem = list.filter(
                (n) => !n.is_read && n.type === 'system' && n.data?.url && !shownSystemIdsRef.current.has(n.id)
            );
            if (unreadSystem.length > 0) {
                unreadSystem.forEach((n) => shownSystemIdsRef.current.add(n.id));
                setPopupQueue((prev) => {
                    const existingIds = new Set(prev.map((p) => p.id || p._id));
                    const fresh = unreadSystem.filter((n) => !existingIds.has(n.id));
                    return [...fresh, ...prev].slice(0, 10);
                });
            }
        } catch (err) {
            console.error('Fetch notifications error:', err);
        }
    }, [user]);

    useEffect(() => {
        if (user && !user.isGuest) fetchNotifications();
        else {
            shownSystemIdsRef.current.clear();
            setNotifications([]);
            setUnreadCount(0);
            setPopupQueue([]);
        }
    }, [user, fetchNotifications]);

    useEffect(() => {
        if (!socket) return;
        socket.on('new_notification', (payload) => {
            const id = payload.id || payload._id?.toString?.() || payload._id;
            const notifId = typeof id === 'string' ? id : id?.toString?.();
            const notif = {
                _id: id,
                id: notifId,
                type: payload.type,
                title: payload.title,
                message: payload.message,
                data: payload.data || {},
                is_read: false,
                created_at: new Date().toISOString(),
            };
            setPopupQueue(prev => [notif, ...prev].slice(0, 10));
            setNotifications(prev => [notif, ...prev].slice(0, 50));
            setUnreadCount(c => c + 1);
            setTimeout(() => {
                setPopupQueue(prev => prev.filter(n => (n.id || n._id) !== notifId));
            }, 8000);
        });
        return () => socket.off('new_notification');
    }, [socket]);

    const removePopup = useCallback((id) => {
        setPopupQueue(prev => prev.filter(n => (n.id || n._id) !== id));
    }, []);

    const acceptGameInvite = useCallback(async (notification) => {
        const notifId = (notification.id || notification._id?.toString?.() || notification._id)?.toString?.();
        const roomIdFromData = notification.data?.room_id;
        let roomId = roomIdFromData;

        if (notifId) {
            try {
                const res = await api.post(`/api/notifications/${notifId}/accept-game`, {});
                if (res.data?.room_id) roomId = res.data.room_id;
            } catch (err) {
                console.error('Accept game invite error:', err);
            }
        }

        if (roomId) {
            navigate(`/game/${roomId}`);
        }

        const idMatch = (n) => (n.id || n._id?.toString?.() || n._id)?.toString?.() === notifId;
        setNotifications(prev => prev.filter(n => !idMatch(n)));
        setPopupQueue(prev => prev.filter(n => !idMatch(n)));
        setUnreadCount(c => Math.max(0, c - 1));
    }, [navigate]);

    const markAsRead = useCallback(async (id) => {
        const targetId = id?.toString?.();
        if (!targetId) return;
        try {
            await api.post(`/api/notifications/${targetId}/read`, {});
            let wasUnread = false;
            setNotifications((prev) =>
                prev.map((n) => {
                    const nid = (n.id || n._id)?.toString?.();
                    if (nid === targetId) {
                        if (!n.is_read) wasUnread = true;
                        return { ...n, is_read: true };
                    }
                    return n;
                })
            );
            if (wasUnread) {
                setUnreadCount((c) => Math.max(0, c - 1));
            }
            setPopupQueue((prev) => prev.filter((n) => (n.id || n._id)?.toString?.() !== targetId));
        } catch (err) {
            console.error('Mark read error:', err);
        }
    }, []);

    const markAllAsRead = useCallback(async () => {
        try {
            await api.post('/api/notifications/read-all', {});
            setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
            setUnreadCount(0);
        } catch (err) {
            console.error('Mark all read error:', err);
        }
    }, []);

    const deleteNotification = useCallback(async (id) => {
        const targetId = id?.toString?.();
        if (!targetId) return;
        try {
            await api.delete(`/api/notifications/${targetId}`);
            let wasUnread = false;
            setNotifications((prev) =>
                prev.filter((n) => {
                    const nid = (n.id || n._id)?.toString?.();
                    if (nid === targetId) {
                        if (!n.is_read) wasUnread = true;
                        return false;
                    }
                    return true;
                })
            );
            if (wasUnread) {
                setUnreadCount((c) => Math.max(0, c - 1));
            }
            setPopupQueue((prev) => prev.filter((n) => (n.id || n._id)?.toString?.() !== targetId));
        } catch (err) {
            console.error('Delete notification error:', err);
        }
    }, []);

    const dismissPopup = useCallback((id) => {
        removePopup(id);
    }, [removePopup]);

    const value = {
        notifications,
        unreadCount,
        popupQueue,
        fetchNotifications,
        acceptGameInvite,
        markAsRead,
        markAllAsRead,
        deleteNotification,
        removePopup: dismissPopup,
    };

    return (
        <NotificationContext.Provider value={value}>
            {children}
        </NotificationContext.Provider>
    );
};
