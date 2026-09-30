import React from 'react';
import { AppNotification } from '../types';
import { Radio, Calendar, Megaphone, Check, Bell } from 'lucide-react';

interface NotificationsViewProps {
  notifications: AppNotification[];
  onMarkAllRead: () => void;
}

const NotificationsView: React.FC<NotificationsViewProps> = ({ notifications, onMarkAllRead }) => {
  const getIcon = (type: AppNotification['type']) => {
    switch (type) {
      case 'LIVE': return <Radio className="w-5 h-5 text-freq-alert animate-pulse" />;
      case 'REMINDER': return <Calendar className="w-5 h-5 text-freq-electric" />;
      case 'ANNOUNCEMENT': return <Megaphone className="w-5 h-5 text-freq-neon" />;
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
    <div className="p-6 max-w-3xl mx-auto animate-fade-in pb-24">
      <div className="flex items-center justify-between mb-8">
        <h1 className="text-3xl font-black text-white tracking-tighter flex items-center gap-3">
           NOTIFICATIONS
           {notifications.some(n => !n.read) && <span className="w-3 h-3 bg-freq-alert rounded-full"></span>}
        </h1>
        <button 
           onClick={onMarkAllRead}
           className="text-xs font-mono font-bold text-gray-500 hover:text-white flex items-center gap-2 border border-zinc-800 px-3 py-1.5 rounded bg-zinc-900"
        >
           <Check className="w-3 h-3" /> MARK ALL READ
        </button>
      </div>

      <div className="space-y-4">
         {notifications.length === 0 ? (
            <div className="text-center py-20 text-gray-500">
               <Bell className="w-12 h-12 mx-auto mb-4 opacity-20" />
               <p>No notifications yet.</p>
            </div>
         ) : (
            notifications.map((notification) => (
              <div 
                key={notification.id} 
                className={`p-6 bg-zinc-900 border border-zinc-800 rounded-xl border-l-4 ${getBorderColor(notification.type)} ${notification.read ? 'opacity-60' : 'bg-zinc-800/50'}`}
              >
                <div className="flex items-start gap-4">
                  <div className="mt-1 p-2 rounded-full bg-black border border-zinc-800">
                    {getIcon(notification.type)}
                  </div>
                  <div className="flex-1">
                    <div className="flex justify-between items-start mb-2">
                       <h4 className={`text-lg font-bold leading-tight ${notification.read ? 'text-gray-400' : 'text-white'}`}>
                         {notification.title}
                       </h4>
                       <span className="text-xs font-mono text-gray-600 uppercase tracking-wider whitespace-nowrap">{notification.timestamp}</span>
                    </div>
                    <p className="text-sm text-gray-400 leading-relaxed">{notification.message}</p>
                  </div>
                </div>
              </div>
            ))
         )}
      </div>
    </div>
  );
};

export default NotificationsView;