import React from 'react';
import { AppNotification } from '../types';
import { Radio, Calendar, Megaphone, Check, X, Bell } from 'lucide-react';

interface NotificationsPanelProps {
  notifications: AppNotification[];
  onClose: () => void;
  onMarkAllRead: () => void;
}

const NotificationsPanel: React.FC<NotificationsPanelProps> = ({ notifications, onClose, onMarkAllRead }) => {
  const getIcon = (type: AppNotification['type']) => {
    switch (type) {
      case 'LIVE': return <Radio className="w-4 h-4 text-freq-alert animate-pulse" />;
      case 'REMINDER': return <Calendar className="w-4 h-4 text-freq-electric" />;
      case 'ANNOUNCEMENT': return <Megaphone className="w-4 h-4 text-freq-neon" />;
    }
  };

  const getBorderColor = (type: AppNotification['type']) => {
    switch (type) {
      case 'LIVE': return 'border-l-freq-alert';
      case 'REMINDER': return 'border-l-freq-electric';
      case 'ANNOUNCEMENT': return 'border-l-freq-neon';
      default: return 'border-l-zinc-700';
    }
  };

  return (
    <div className="absolute top-16 right-4 md:right-20 w-80 md:w-96 bg-zinc-900 border border-zinc-800 rounded-xl shadow-2xl z-50 overflow-hidden animate-fade-in flex flex-col">
      <div className="p-4 border-b border-zinc-800 flex items-center justify-between bg-black/50 backdrop-blur">
        <div className="flex items-center gap-2">
           <Bell className="w-4 h-4 text-white" />
           <span className="font-bold text-sm text-white">NOTIFICATIONS</span>
        </div>
        <div className="flex items-center gap-2">
            <button 
              onClick={onMarkAllRead}
              className="text-xs font-mono text-gray-500 hover:text-white flex items-center gap-1 transition-colors"
              title="Mark all as read"
            >
              <Check className="w-3 h-3" /> MARK READ
            </button>
            <button 
                onClick={onClose}
                className="text-gray-500 hover:text-white ml-2"
            >
                <X className="w-4 h-4" />
            </button>
        </div>
      </div>

      <div className="max-h-[400px] overflow-y-auto custom-scrollbar">
        {notifications.length === 0 ? (
          <div className="p-8 text-center text-gray-500 text-sm font-mono">
            No new notifications.
          </div>
        ) : (
          <div className="divide-y divide-zinc-800/50">
            {notifications.map((notification) => (
              <div 
                key={notification.id} 
                className={`p-4 hover:bg-zinc-800/50 transition-colors cursor-pointer border-l-4 ${getBorderColor(notification.type)} ${notification.read ? 'opacity-60' : 'bg-white/5'}`}
              >
                <div className="flex items-start gap-3">
                  <div className="mt-1 p-1.5 rounded-full bg-black border border-zinc-800">
                    {getIcon(notification.type)}
                  </div>
                  <div className="flex-1">
                    <div className="flex justify-between items-start mb-1">
                       <h4 className={`text-sm font-bold leading-tight ${notification.read ? 'text-gray-400' : 'text-white'}`}>
                         {notification.title}
                       </h4>
                       {!notification.read && <span className="w-2 h-2 rounded-full bg-freq-neon block mt-1"></span>}
                    </div>
                    <p className="text-xs text-gray-400 leading-relaxed mb-2">{notification.message}</p>
                    <span className="text-[10px] font-mono text-gray-600 uppercase tracking-wider">{notification.timestamp}</span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
      
      <div className="p-3 bg-black border-t border-zinc-800 text-center">
        <button className="text-xs font-mono font-bold text-gray-500 hover:text-freq-electric transition-colors">
            VIEW ALL
        </button>
      </div>
    </div>
  );
};

export default NotificationsPanel;