import { createContext, useState, useContext, useEffect, useRef } from 'react';
import { api } from '../config/api';

const AuthContext = createContext();

export const useAuth = () => {
    const context = useContext(AuthContext);
    if (!context) {
        throw new Error('useAuth must be used within AuthProvider');
    }
    return context;
};

export const AuthProvider = ({ children }) => {
    const [user, setUser] = useState(null);
    const [token, setToken] = useState(localStorage.getItem('token'));
    const [loading, setLoading] = useState(true);
    const skipNextFetchRef = useRef(false);

    useEffect(() => {
        const checkAuth = async () => {
            if (token) {
                if (skipNextFetchRef.current) {
                    skipNextFetchRef.current = false;
                    setLoading(false);
                    return;
                }
                await fetchUser();
            } else {
                const guestSession = localStorage.getItem('guest_session');
                if (guestSession) {
                    try {
                        const guestUser = JSON.parse(guestSession);
                        setUser(guestUser);
                    } catch (e) {
                        localStorage.removeItem('guest_session');
                    }
                }
                setLoading(false);
            }
        };
        checkAuth();
    }, [token]);

    const fetchUser = async () => {
        try {
            const response = await api.get('/api/auth/me');
            setUser(response.data.user);
        } catch (error) {
            console.error('Failed to fetch user:', error);
            logout();
        } finally {
            setLoading(false);
        }
    };

    const login = async (identifier, password) => {
        const response = await api.post('/api/auth/login', {
            identifier,
            password
        });
        const { token: newToken, user: userData } = response.data;

        localStorage.removeItem('guest_session');

        if (newToken !== token) {
            skipNextFetchRef.current = true;
        }
        localStorage.setItem('token', newToken);
        setToken(newToken);
        setUser(userData);
        return response.data;
    };

    const loginAsGuest = () => {
        const guestUser = {
            _id: `guest_${Date.now()}`,
            username: 'Guest',
            isGuest: true,
            rating: 800,
            avatar: `https://api.dicebear.com/7.x/pixel-art/svg?seed=Guest`
        };

        localStorage.setItem('guest_session', JSON.stringify(guestUser));
        setUser(guestUser);
    };

    const register = async (username, email, password, gender, avatar) => {
        const response = await api.post('/api/auth/register', {
            username,
            email,
            password,
            gender,
            ...(avatar ? { avatar } : {})
        });
        return response.data;
    };

    const verify = async (email, code) => {
        const response = await api.post('/api/auth/verify', {
            email,
            code
        });
        return response.data;
    };

    const resendVerification = async (email) => {
        const response = await api.post('/api/auth/resend-verification', { email });
        return response.data;
    };

    const logout = () => {
        localStorage.removeItem('token');
        localStorage.removeItem('guest_session');
        setToken(null);
        setUser(null);
    };

    const value = {
        user,
        token,
        loading,
        login,
        loginAsGuest,
        register,
        verify,
        resendVerification,
        logout,
        updateUser: setUser,
        isAuthenticated: !!user
    };

    return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};
