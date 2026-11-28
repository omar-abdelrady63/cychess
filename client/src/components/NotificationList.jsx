import { Check, Trash2 } from 'lucide-react';

const NotificationList = ({
    notifications,
    limit = 20,
    compact = false,
    onAcceptInvite,
    onNavigate,
    onMarkRead,
    onDelete,
}) => {
    if (!notifications || notifications.length === 0) {
        return (
            <p className={`text-muted-foreground ${compact ? 'text-xs' : 'text-sm'} py-6 text-center`}>
                No notifications
            </p>
        );
    }

    return notifications.slice(0, limit).map((n) => {
        const id = n.id || n._id;
        return (
            <div
                key={id}
                className={`rounded-lg border bg-background ${compact ? 'p-2.5' : 'p-3'} ${
                    n.is_read ? 'border-border opacity-80' : 'border-[var(--accent-border)]'
                }`}
            >
                <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                        <p className={`text-foreground ${compact ? 'text-xs' : 'text-sm'} font-medium flex items-center gap-1.5`}>
                            {!n.is_read && <span className="w-1.5 h-1.5 rounded-full bg-primary shrink-0" aria-hidden="true" />}
                            <span className="truncate">{n.title}</span>
                        </p>
                        <p className="text-muted-foreground text-xs mt-0.5">{n.message}</p>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                        {!n.is_read && onMarkRead && (
                            <button
                                type="button"
                                onClick={(e) => {
                                    e.stopPropagation();
                                    onMarkRead(id);
                                }}
                                aria-label="Mark as read"
                                title="Mark as read"
                                className="w-6 h-6 rounded-md text-muted-foreground hover:text-primary hover:bg-surface-elevated inline-flex items-center justify-center transition-colors"
                            >
                                <Check size={13} aria-hidden="true" />
                            </button>
                        )}
                        {onDelete && (
                            <button
                                type="button"
                                onClick={(e) => {
                                    e.stopPropagation();
                                    onDelete(id);
                                }}
                                aria-label="Delete notification"
                                title="Delete notification"
                                className="w-6 h-6 rounded-md text-muted-foreground hover:text-destructive hover:bg-surface-elevated inline-flex items-center justify-center transition-colors"
                            >
                                <Trash2 size={13} aria-hidden="true" />
                            </button>
                        )}
                    </div>
                </div>
                {n.type === 'game_invite' && (
                    <button
                        type="button"
                        onClick={(e) => {
                            e.stopPropagation();
                            onAcceptInvite?.(n);
                        }}
                        className="btn-primary w-full mt-2 min-h-[34px] py-1 text-xs"
                    >
                        Accept &amp; join
                    </button>
                )}
                {n.type === 'system' && n.data?.url && (
                    <button
                        type="button"
                        onClick={(e) => {
                            e.stopPropagation();
                            onNavigate?.(n.data.url);
                        }}
                        className="btn-primary w-full mt-2 min-h-[34px] py-1 text-xs"
                    >
                        Choose gender
                    </button>
                )}
            </div>
        );
    });
};

export default NotificationList;
