import { createContext, useContext, useEffect, useState, useRef } from 'react';
import { useAuth } from './AuthContext';
import { SOCKET_URL } from '../config/api';

const SocketContext = createContext();

export const useSocket = () => {
    const context = useContext(SocketContext);
    if (!context) {
        throw new Error('useSocket must be used within SocketProvider');
    }
    return context;
};

export const SocketProvider = ({ children }) => {
    const [socket, setSocket] = useState(null);
    const [isConnected, setIsConnected] = useState(false);
    const { user, token } = useAuth();
    const socketRef = useRef(null);

    useEffect(() => {
        if (socketRef.current) {
            socketRef.current.disconnect();
            socketRef.current = null;
            setSocket(null);
            setIsConnected(false);
        }

        if (!user) return;
        const guestId = user.isGuest ? (user._id || user.id) : undefined;
        if (!token && !guestId) return;

        let cancelled = false;
        let createdSocket = null;

        import('socket.io-client').then(({ io }) => {
            if (cancelled) return;

            const newSocket = io(SOCKET_URL || undefined, {
                transports: ['websocket', 'polling'],
                auth: token ? { token } : { guestId }
            });
            createdSocket = newSocket;

            newSocket.on('connect', () => {
                setIsConnected(true);
                newSocket.emit('authenticate');
            });

            newSocket.on('disconnect', () => {
                setIsConnected(false);
            });

            newSocket.on('connect_error', (err) => {
                console.error('Socket connection error:', err);
                setIsConnected(false);
            });

            socketRef.current = newSocket;
            setSocket(newSocket);
        });

        return () => {
            cancelled = true;
            if (createdSocket) {
                createdSocket.disconnect();
            }
            socketRef.current = null;
        };

    }, [token, user?._id, user?.id]);

    const value = {
        socket,
        isConnected
    };

    return <SocketContext.Provider value={value}>{children}</SocketContext.Provider>;
};