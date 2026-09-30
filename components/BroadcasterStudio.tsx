import React, { useState, useEffect, useRef } from 'react';
import { 
  Mic, MicOff, Radio, Users, MessageSquare, Play, Pause, 
  SkipForward, AlertCircle, Settings, UserPlus, Music2, 
  Volume2, FastForward, Activity, Zap, Speaker, Layers
} from 'lucide-react';
import AudioVisualizer from './AudioVisualizer';
import AICopilot from './AICopilot';
import { MOCK_CHAT, MOCK_PLAYLIST } from '../constants';
import { ChatMessage } from '../types';

const BroadcasterStudio: React.FC = () => {
  const [isLive, setIsLive] = useState(false);
  const [micActive, setMicActive] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [showAI, setShowAI] = useState(false);
  const [chat, setChat] = useState<ChatMessage[]>(MOCK_CHAT);
  const [volume, setVolume] = useState(80);
  const [crossfade, setCrossfade] = useState(50);
  const [listeners, setListeners] = useState(0);

  // Timer state
  const [time, setTime] = useState(0);

  useEffect(() => {
    let interval: ReturnType<typeof setInterval>;
    if (isLive) {
      interval = setInterval(() => setTime(t => t + 1), 1000);
    } else {
      setTime(0);
    }
    return () => clearInterval(interval);
  }, [isLive]);

  const formatTime = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  };

  const toggleLive = () => {
    if (isLive) {
      if (confirm("End broadcast? This will disconnect all listeners.")) {
        setIsLive(false);
        setMicActive(false);
        setIsPlaying(false);
        setListeners(0);
      }
    } else {
      setIsLive(true);
      setListeners(124);
      setMicActive(true);
    }
  };

  const handleSoundEffect = (name: string) => {
    // In a real app, this would play an audio file
    console.log(`Playing SFX: ${name}`);
  };

  return (
    <div className="flex h-[calc(100vh-64px)] overflow-hidden bg-black text-white font-sans">
      
      {/* LEFT: Main Command Center (2/3 width) */}
      <div className="flex-1 flex flex-col p-4 md:p-6 gap-4 overflow-y-auto">
        
        {/* TOP ROW: Status & Mic */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 min-h-[180px]">
           
           {/* BROADCAST CONTROL */}
           <div className={`col-span-1 rounded-2xl border-2 p-6 flex flex-col items-center justify-center relative overflow-hidden transition-all ${isLive ? 'bg-zinc-900 border-freq-alert' : 'bg-zinc-900 border-zinc-800'}`}>
              <div className="absolute top-4 left-4 flex flex-col">
                 <span className="text-xs font-mono text-gray-500 uppercase tracking-widest">Broadcast Time</span>
                 <span className={`text-2xl font-mono font-bold ${isLive ? 'text-white' : 'text-zinc-600'}`}>{formatTime(time)}</span>
              </div>
              
              <button 
                onClick={toggleLive}
                className={`w-24 h-24 rounded-full border-4 flex flex-col items-center justify-center shadow-2xl transition-all hover:scale-105 active:scale-95 z-10 ${isLive ? 'bg-freq-alert border-white text-white shadow-[0_0_50px_rgba(255,0,51,0.5)]' : 'bg-zinc-800 border-zinc-700 text-gray-500 hover:text-white hover:border-gray-500'}`}
              >
                 <Radio className={`w-8 h-8 mb-1 ${isLive ? 'animate-pulse' : ''}`} />
                 <span className="font-black text-[10px] tracking-widest">{isLive ? 'ON AIR' : 'GO LIVE'}</span>
              </button>

              {isLive && (
                 <div className="absolute bottom-4 flex items-center gap-2 text-freq-neon animate-pulse">
                    <Users className="w-4 h-4" />
                    <span className="font-mono font-bold text-sm">{listeners} LISTENING</span>
                 </div>
              )}
           </div>

           {/* MIC CONTROL */}
           <div className="col-span-1 lg:col-span-2 bg-zinc-900 rounded-2xl border border-zinc-800 p-6 flex flex-col justify-between relative overflow-hidden group">
              <div className="flex justify-between items-start mb-4 relative z-10">
                 <div className="flex items-center gap-2">
                    <div className={`p-2 rounded-lg ${micActive ? 'bg-freq-neon text-black' : 'bg-zinc-800 text-gray-500'}`}>
                      {micActive ? <Mic className="w-5 h-5" /> : <MicOff className="w-5 h-5" />}
                    </div>
                    <div>
                       <h3 className="font-bold text-white leading-none">MICROPHONE</h3>
                       <span className="text-xs text-gray-500 font-mono">INPUT 1 (L/R)</span>
                    </div>
                 </div>
                 <button 
                   onClick={() => setMicActive(!micActive)}
                   className={`px-4 py-2 rounded font-bold text-xs tracking-wider transition-colors ${micActive ? 'bg-freq-neon text-black hover:bg-white' : 'bg-zinc-800 text-gray-400 hover:text-white'}`}
                 >
                    {micActive ? 'MUTE' : 'UNMUTE'}
                 </button>
              </div>

              {/* Visualizer Area */}
              <div className="flex-1 bg-black/50 rounded-lg border border-zinc-800 relative overflow-hidden mb-4">
                 <AudioVisualizer isActive={micActive} color={micActive ? "#00ff41" : "#333"} barCount={60} />
              </div>

              {/* Gain Slider */}
              <div className="flex items-center gap-3 relative z-10">
                 <Volume2 className="w-4 h-4 text-gray-500" />
                 <input 
                   type="range" 
                   min="0" max="100" 
                   value={volume}
                   onChange={(e) => setVolume(parseInt(e.target.value))}
                   className="w-full h-1 bg-zinc-700 rounded-lg appearance-none cursor-pointer accent-freq-neon"
                 />
                 <span className="text-xs font-mono text-gray-400 w-8 text-right">{volume}%</span>
              </div>
           </div>
        </div>

        {/* MIDDLE ROW: Decks & Mixer */}
        <div className="flex-1 grid grid-cols-1 lg:grid-cols-2 gap-4 min-h-[300px]">
           
           {/* DECK A: Now Playing */}
           <div className="bg-zinc-900 rounded-2xl border border-zinc-800 p-6 flex flex-col relative overflow-hidden">
              <div className="flex justify-between items-center mb-6">
                 <span className="text-xs font-black text-freq-electric tracking-widest border border-freq-electric px-2 py-1 rounded">DECK A - LIVE</span>
                 <Settings className="w-4 h-4 text-gray-600 hover:text-white cursor-pointer" />
              </div>

              <div className="flex-1 flex flex-col items-center justify-center text-center mb-6">
                 <div className={`w-32 h-32 md:w-48 md:h-48 rounded-full border-4 overflow-hidden mb-4 shadow-2xl ${isPlaying ? 'animate-[spin_4s_linear_infinite] border-freq-electric' : 'border-zinc-700'}`}>
                    <img src={MOCK_PLAYLIST[0].coverUrl} className="w-full h-full object-cover" />
                 </div>
                 <h2 className="text-xl md:text-2xl font-black text-white truncate w-full">{MOCK_PLAYLIST[0].title}</h2>
                 <p className="text-freq-electric font-mono">{MOCK_PLAYLIST[0].artist}</p>
              </div>

              {/* Transport Controls */}
              <div className="bg-black/40 rounded-xl p-4 flex items-center justify-between border border-zinc-800">
                 <div className="font-mono text-xl text-freq-electric tracking-widest">
                    {isPlaying ? '2:14' : '0:00'}
                 </div>
                 <div className="flex items-center gap-4">
                    <button 
                      onClick={() => setIsPlaying(!isPlaying)}
                      className="w-12 h-12 bg-white rounded-full flex items-center justify-center text-black hover:scale-105 transition-transform"
                    >
                       {isPlaying ? <Pause className="w-6 h-6 fill-black" /> : <Play className="w-6 h-6 fill-black ml-1" />}
                    </button>
                    <button className="text-gray-400 hover:text-white transition-colors">
                       <SkipForward className="w-6 h-6" />
                    </button>
                 </div>
              </div>
           </div>

           {/* DECK B: Queue & Crossfader */}
           <div className="flex flex-col gap-4">
              
              {/* Queue List */}
              <div className="flex-1 bg-zinc-900 rounded-2xl border border-zinc-800 p-6 flex flex-col">
                 <div className="flex justify-between items-center mb-4">
                    <h3 className="font-bold text-gray-400 flex items-center gap-2">
                       <Layers className="w-4 h-4" /> QUEUE
                    </h3>
                    <button className="text-xs font-bold text-freq-neon hover:underline">+ ADD TRACK</button>
                 </div>
                 
                 <div className="flex-1 overflow-y-auto space-y-2 pr-2 custom-scrollbar">
                    {MOCK_PLAYLIST.slice(1).map((song, i) => (
                       <div key={song.id} className="flex items-center gap-3 p-3 rounded-lg bg-black/40 border border-zinc-800 hover:border-zinc-600 transition-colors group cursor-pointer">
                          <span className="text-xs font-mono text-gray-600 w-4">{i + 1}</span>
                          <img src={song.coverUrl} className="w-10 h-10 rounded object-cover" />
                          <div className="flex-1 min-w-0">
                             <h4 className="font-bold text-sm text-white truncate">{song.title}</h4>
                             <p className="text-xs text-gray-500">{song.artist}</p>
                          </div>
                          <span className="text-xs font-mono text-gray-500">{song.duration}</span>
                       </div>
                    ))}
                    {/* Placeholder for more queue items */}
                    <div className="p-3 rounded-lg border border-dashed border-zinc-800 text-center text-xs text-gray-600 font-mono hover:border-zinc-600 cursor-pointer">
                       Drop files here to upload
                    </div>
                 </div>
              </div>

              {/* Crossfader */}
              <div className="bg-zinc-900 rounded-2xl border border-zinc-800 p-4">
                 <div className="flex justify-between text-[10px] font-mono font-bold text-gray-500 mb-2 uppercase">
                    <span>Deck A</span>
                    <span>Crossfade</span>
                    <span>Deck B</span>
                 </div>
                 <input 
                   type="range" 
                   min="0" max="100" 
                   value={crossfade}
                   onChange={(e) => setCrossfade(parseInt(e.target.value))}
                   className="w-full h-8 appearance-none bg-black rounded-full border border-zinc-800 cursor-pointer overflow-hidden [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:w-8 [&::-webkit-slider-thumb]:h-8 [&::-webkit-slider-thumb]:bg-zinc-600 [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:border-2 [&::-webkit-slider-thumb]:border-white"
                 />
              </div>

           </div>
        </div>

        {/* BOTTOM ROW: Soundboard & Tools */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 h-auto md:h-32">
           
           {/* Soundboard Buttons */}
           <button 
             onClick={() => handleSoundEffect('Airhorn')}
             className="bg-zinc-900 border border-zinc-800 rounded-xl p-4 flex flex-col items-center justify-center gap-2 hover:bg-yellow-500/10 hover:border-yellow-500 hover:text-yellow-500 transition-all group active:scale-95"
           >
              <Zap className="w-6 h-6 text-gray-500 group-hover:text-yellow-500 transition-colors" />
              <span className="font-bold text-xs uppercase tracking-widest">Airhorn</span>
           </button>

           <button 
             onClick={() => handleSoundEffect('Applause')}
             className="bg-zinc-900 border border-zinc-800 rounded-xl p-4 flex flex-col items-center justify-center gap-2 hover:bg-purple-500/10 hover:border-purple-500 hover:text-purple-500 transition-all group active:scale-95"
           >
              <Users className="w-6 h-6 text-gray-500 group-hover:text-purple-500 transition-colors" />
              <span className="font-bold text-xs uppercase tracking-widest">Applause</span>
           </button>

           <button 
             className="bg-zinc-900 border border-zinc-800 rounded-xl p-4 flex flex-col items-center justify-center gap-2 hover:bg-red-500/10 hover:border-red-500 hover:text-red-500 transition-all group active:scale-95"
           >
              <AlertCircle className="w-6 h-6 text-gray-500 group-hover:text-red-500 transition-colors" />
              <span className="font-bold text-xs uppercase tracking-widest">Dump (7s)</span>
           </button>

           <button 
             className="bg-zinc-900 border border-zinc-800 rounded-xl p-4 flex flex-col items-center justify-center gap-2 hover:bg-blue-500/10 hover:border-blue-500 hover:text-blue-500 transition-all group active:scale-95"
           >
              <UserPlus className="w-6 h-6 text-gray-500 group-hover:text-blue-500 transition-colors" />
              <span className="font-bold text-xs uppercase tracking-widest">Invite Co-host</span>
           </button>

        </div>

      </div>

      {/* RIGHT: Sidebar (Chat / AI) (1/3 width) */}
      <div className="w-80 border-l border-zinc-900 bg-zinc-950 flex flex-col">
        {showAI ? (
          <AICopilot />
        ) : (
          <>
            <div className="h-16 flex items-center justify-between px-4 border-b border-zinc-900">
               <div className="flex items-center gap-2">
                  <MessageSquare className="w-4 h-4 text-freq-neon" />
                  <span className="font-black text-sm tracking-wider">LIVE CHAT</span>
               </div>
               <button 
                  onClick={() => setShowAI(true)}
                  className="text-xs font-bold bg-zinc-900 border border-zinc-800 px-2 py-1 rounded hover:text-freq-electric hover:border-freq-electric transition-colors"
               >
                  AI TOOLS
               </button>
            </div>
            
            <div className="flex-1 overflow-y-auto p-4 space-y-4">
               {chat.map((msg) => (
                 <div key={msg.id} className="text-sm group animate-fade-in">
                   <div className="flex items-baseline justify-between mb-1">
                      <span className={`font-bold text-xs ${msg.isHost ? 'text-yellow-400' : 'text-gray-400'}`}>{msg.user}</span>
                      <span className="text-[10px] text-gray-600">{msg.timestamp.toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'})}</span>
                   </div>
                   <p className="text-gray-300 leading-relaxed">{msg.text}</p>
                 </div>
               ))}
            </div>

            <div className="p-4 border-t border-zinc-900 bg-black">
              <div className="relative">
                 <input 
                   type="text" 
                   placeholder="Send message as Host..." 
                   className="w-full bg-zinc-900 border border-zinc-800 rounded-lg p-3 text-sm text-white focus:border-freq-neon focus:outline-none transition-colors pr-10"
                   onKeyDown={(e) => {
                     if (e.key === 'Enter') {
                       // Add message logic here
                       e.currentTarget.value = '';
                     }
                   }}
                 />
                 <button className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-500 hover:text-white">
                    <FastForward className="w-4 h-4" />
                 </button>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
};

export default BroadcasterStudio;