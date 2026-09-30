import React from 'react';
import { Station } from '../types';
import { Users, Radio } from 'lucide-react';

interface StationCardProps {
  station: Station;
  onClick: () => void;
}

const StationCard: React.FC<StationCardProps> = ({ station, onClick }) => {
  return (
    <div 
      onClick={onClick}
      className="group bg-freq-panel border border-zinc-800 hover:border-freq-neon/50 rounded-lg p-4 cursor-pointer transition-all duration-300 hover:-translate-y-1 relative overflow-hidden"
    >
      {/* Background Glow on Hover */}
      <div className="absolute inset-0 bg-gradient-to-t from-freq-neon/5 to-transparent opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none" />

      <div className="flex items-start justify-between mb-4 relative z-10">
        <div className="flex items-center gap-3">
          <div className="relative">
            <img 
              src={station.avatarUrl} 
              alt={station.host} 
              className="w-12 h-12 rounded-full border-2 border-zinc-700 object-cover"
            />
            {station.isLive && (
              <span className="absolute -bottom-1 -right-1 w-4 h-4 bg-freq-black rounded-full flex items-center justify-center">
                <span className="w-2.5 h-2.5 bg-freq-alert rounded-full animate-pulse"></span>
              </span>
            )}
          </div>
          <div>
            <h3 className="font-bold text-white leading-tight group-hover:text-freq-neon transition-colors">{station.name}</h3>
            <p className="text-xs text-gray-400 font-mono mt-1">@{station.host}</p>
          </div>
        </div>
        {station.isLive ? (
           <div className="flex items-center gap-1 text-xs font-mono text-freq-alert">
             <Radio className="w-3 h-3" />
             <span>LIVE</span>
           </div>
        ) : (
          <span className="text-xs font-mono text-gray-600">OFFLINE</span>
        )}
      </div>

      <div className="mb-4 relative z-10">
        <p className="text-sm text-gray-400 line-clamp-2">{station.description}</p>
      </div>

      {station.isLive && station.currentTrack && (
         <div className="mb-3 px-2 py-1 bg-black/40 rounded border border-white/5 text-xs text-freq-electric font-mono truncate relative z-10">
            ♫ {station.currentTrack}
         </div>
      )}

      <div className="flex items-center justify-between text-xs text-gray-500 font-mono relative z-10">
        <span className="bg-zinc-900 px-2 py-1 rounded">{station.genre}</span>
        {station.isLive && (
          <div className="flex items-center gap-1">
            <Users className="w-3 h-3" />
            <span>{station.listeners}</span>
          </div>
        )}
      </div>
    </div>
  );
};

export default StationCard;