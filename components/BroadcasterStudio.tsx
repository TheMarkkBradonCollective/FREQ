import React, { useState, useEffect, useRef } from 'react';
import { 
  Mic, MicOff, Radio, Users, MessageSquare, Play, Pause, 
  SkipForward, AlertCircle, Settings, UserPlus, Music2, 
  Volume2, FastForward, Activity, Zap, Speaker, Layers
} from 'lucide-react';
import AudioVisualizer from './AudioVisualizer';
import { ChatMessage } from '../types';
import { BROADCAST } from '../shared/broadcastLanguage';

const BroadcasterStudio: React.FC = () => {
  const [isLive, setIsLive] = useState(false);
  const [micActive, setMicActive] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [chat, setChat] = useState<ChatMessage[]>([]);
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
           <div className={`col-span-1 rounded-2xl border-2 p-6 flex flex-col items-center justify-center relative overflow-hidden transition-all ${isLive ? 'bg-tw-card border-freq-alert' : 'bg-tw-card border-tw-border'}`}>
              <div className="absolute top-4 left-4 flex flex-col">
                 <span className="text-xs font-mono text-tw-text uppercase tracking-widest">Broadcast Time</span>
                 <span className={`text-2xl font-mono font-bold ${isLive ? 'text-white' : 'text-tw-muted'}`}>{formatTime(time)}</span>
              </div>
              
              <button 
                onClick={toggleLive}
                className={`w-24 h-24 rounded-full border-4 flex flex-col items-center justify-center shadow-2xl transition-all hover:scale-105 active:scale-95 z-10 ${isLive ? 'bg-freq-alert border-white text-white shadow-none' : 'bg-tw-hover border-tw-border text-tw-text hover:text-white hover:border-tw-border'}`}
              >
                 <Radio className={`w-8 h-8 mb-1 ${isLive ? 'animate-pulse' : ''}`} />
                 <span className="font-black text-[10px] tracking-widest">{isLive ? BROADCAST.onAir.toUpperCase() : BROADCAST.goOnAir.toUpperCase()}</span>
              </button>

              {isLive && (
                 <div className="absolute bottom-4 flex items-center gap-2 text-freq-neon animate-pulse">
                    <Users className="w-4 h-4" />
                    <span className="font-mono font-bold text-sm">{listeners} LISTENING</span>
                 </div>
              )}
           </div>

           {/* MIC CONTROL */}
           <div className="col-span-1 lg:col-span-2 bg-tw-card rounded-2xl border border-tw-border p-6 flex flex-col justify-between relative overflow-hidden group">
              <div className="flex justify-between items-start mb-4 relative z-10">
                 <div className="flex items-center gap-2">
                    <div className={`p-2 rounded-lg ${micActive ? 'bg-freq-neon text-black' : 'bg-tw-hover text-tw-text'}`}>
                      {micActive ? <Mic className="w-5 h-5" /> : <MicOff className="w-5 h-5" />}
                    </div>
                    <div>
                       <h3 className="font-bold text-white leading-none">MICROPHONE</h3>
                       <span className="text-xs text-tw-text font-mono">INPUT 1 (L/R)</span>
                    </div>
                 </div>
                 <button 
                   onClick={() => setMicActive(!micActive)}
                   className={`px-4 py-2 rounded font-bold text-xs tracking-wider transition-colors ${micActive ? 'bg-freq-neon text-black hover:bg-white' : 'bg-tw-hover text-tw-text hover:text-white'}`}
                 >
                    {micActive ? 'MUTE' : 'UNMUTE'}
                 </button>
              </div>

              {/* Visualizer Area */}
              <div className="flex-1 bg-black/50 rounded-lg border border-tw-border relative overflow-hidden mb-4">
                 <AudioVisualizer isActive={micActive} color={micActive ? "#8fae7b" : "#333"} barCount={60} />
              </div>

              {/* Gain Slider */}
              <div className="flex items-center gap-3 relative z-10">
                 <Volume2 className="w-4 h-4 text-tw-text" />
                 <input 
                   type="range" 
                   min="0" max="100" 
                   value={volume}
                   onChange={(e) => setVolume(parseInt(e.target.value))}
                   className="w-full h-1 bg-tw-hover rounded-lg appearance-none cursor-pointer accent-freq-neon"
                 />
                 <span className="text-xs font-mono text-tw-text w-8 text-right">{volume}%</span>
              </div>
           </div>
        </div>

        {/* MIDDLE ROW: Decks & Mixer */}
        <div className="flex-1 grid grid-cols-1 lg:grid-cols-2 gap-4 min-h-[300px]">
           
           {/* DECK A: Now Playing */}
           <div className="bg-tw-card rounded-2xl border border-tw-border p-6 flex flex-col relative overflow-hidden">
              <div className="flex justify-between items-center mb-6">
                 <span className="text-xs font-black text-freq-electric tracking-widest border border-freq-electric px-2 py-1 rounded">DECK A</span>
                 <Settings className="w-4 h-4 text-tw-muted hover:text-white cursor-pointer" />
              </div>

              <div className="flex-1 flex flex-col items-center justify-center text-center mb-6">
                 <div className={`w-32 h-32 md:w-48 md:h-48 rounded-full border-4 overflow-hidden mb-4 shadow-2xl grid place-items-center bg-black ${isPlaying ? 'animate-[spin_4s_linear_infinite] border-freq-electric' : 'border-tw-border'}`}>
                    <span className="text-xs font-mono text-tw-text">No track</span>
                 </div>
                 <h2 className="text-xl md:text-2xl font-black text-white truncate w-full">Nothing loaded</h2>
                 <p className="text-freq-electric font-mono">Load a file on the DJ desk</p>
              </div>

              {/* Transport Controls */}
              <div className="bg-black/40 rounded-xl p-4 flex items-center justify-between border border-tw-border">
                 <div className="font-mono text-xl text-freq-electric tracking-widest">
                    0:00
                 </div>
                 <div className="flex items-center gap-4">
                    <button 
                      onClick={() => setIsPlaying(!isPlaying)}
                      className="w-12 h-12 bg-white rounded-full flex items-center justify-center text-black hover:scale-105 transition-transform"
                    >
                       {isPlaying ? <Pause className="w-6 h-6 fill-black" /> : <Play className="w-6 h-6 fill-black ml-1" />}
                    </button>
                    <button className="text-tw-text hover:text-white transition-colors">
                       <SkipForward className="w-6 h-6" />
                    </button>
                 </div>
              </div>
           </div>

           {/* DECK B: Queue & Crossfader */}
           <div className="flex flex-col gap-4">
              
              {/* Queue List */}
              <div className="flex-1 bg-tw-card rounded-2xl border border-tw-border p-6 flex flex-col">
                 <div className="flex justify-between items-center mb-4">
                    <h3 className="font-bold text-tw-text flex items-center gap-2">
                       <Layers className="w-4 h-4" /> QUEUE
                    </h3>
                    <button className="text-xs font-bold text-freq-neon hover:underline">+ ADD TRACK</button>
                 </div>
                 
                 <div className="flex-1 overflow-y-auto space-y-2 pr-2 custom-scrollbar">
                    <div className="p-3 rounded-lg border border-dashed border-tw-border text-center text-xs text-tw-muted font-mono">
                       Queue is empty. Load tracks on the DJ desk.
                    </div>
                 </div>
              </div>

              {/* Crossfader */}
              <div className="bg-tw-card rounded-2xl border border-tw-border p-4">
                 <div className="flex justify-between text-[10px] font-mono font-bold text-tw-text mb-2 uppercase">
                    <span>Deck A</span>
                    <span>Crossfade</span>
                    <span>Deck B</span>
                 </div>
                 <input 
                   type="range" 
                   min="0" max="100" 
                   value={crossfade}
                   onChange={(e) => setCrossfade(parseInt(e.target.value))}
                   className="w-full h-8 appearance-none bg-black rounded-full border border-tw-border cursor-pointer overflow-hidden [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:w-8 [&::-webkit-slider-thumb]:h-8 [&::-webkit-slider-thumb]:bg-tw-hover [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:border-2 [&::-webkit-slider-thumb]:border-white"
                 />
              </div>

           </div>
        </div>

        {/* BOTTOM ROW: Soundboard & Tools */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 h-auto md:h-32">
           
           {/* Soundboard Buttons */}
           <button 
             onClick={() => handleSoundEffect('Airhorn')}
             className="bg-tw-card border border-tw-border rounded-xl p-4 flex flex-col items-center justify-center gap-2 hover:bg-tw-purple/10 hover:border-freq-neon hover:text-freq-neon transition-all group active:scale-95"
           >
              <Zap className="w-6 h-6 text-tw-text group-hover:text-freq-neon transition-colors" />
              <span className="font-bold text-xs uppercase tracking-widest">Airhorn</span>
           </button>

           <button 
             onClick={() => handleSoundEffect('Applause')}
             className="bg-tw-card border border-tw-border rounded-xl p-4 flex flex-col items-center justify-center gap-2 hover:bg-tw-purple/10 hover:border-freq-neon hover:text-freq-neon transition-all group active:scale-95"
           >
              <Users className="w-6 h-6 text-tw-text group-hover:text-freq-neon transition-colors" />
              <span className="font-bold text-xs uppercase tracking-widest">Applause</span>
           </button>

           <button 
             className="bg-tw-card border border-tw-border rounded-xl p-4 flex flex-col items-center justify-center gap-2 hover:bg-[#b58f8f]/10 hover:border-[#b58f8f] hover:text-[#d6bcbc] transition-all group active:scale-95"
           >
              <AlertCircle className="w-6 h-6 text-tw-text group-hover:text-[#d6bcbc] transition-colors" />
              <span className="font-bold text-xs uppercase tracking-widest">Dump (7s)</span>
           </button>

           <button 
             className="bg-tw-card border border-tw-border rounded-xl p-4 flex flex-col items-center justify-center gap-2 hover:bg-tw-purple/10 hover:border-freq-neon hover:text-freq-neon transition-all group active:scale-95"
           >
              <UserPlus className="w-6 h-6 text-tw-text group-hover:text-freq-neon transition-colors" />
              <span className="font-bold text-xs uppercase tracking-widest">Invite Co-host</span>
           </button>

        </div>

      </div>

      {/* RIGHT: Live chat */}
      <div className="w-80 border-l border-tw-border bg-tw-bg flex flex-col">
            <div className="h-16 flex items-center justify-between px-4 border-b border-tw-border">
               <div className="flex items-center gap-2">
                  <MessageSquare className="w-4 h-4 text-freq-neon" />
                  <span className="font-black text-sm tracking-wider">STATION CHAT</span>
               </div>
            </div>
            
            <div className="flex-1 overflow-y-auto p-4 space-y-4">
               {chat.map((msg) => (
                 <div key={msg.id} className="text-sm group animate-fade-in">
                   <div className="flex items-baseline justify-between mb-1">
                      <span className={`font-bold text-xs ${msg.isHost ? 'text-freq-neon' : 'text-tw-text'}`}>{msg.user}</span>
                      <span className="text-[10px] text-tw-muted">{msg.timestamp.toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'})}</span>
                   </div>
                   <p className="text-white leading-relaxed">{msg.text}</p>
                 </div>
               ))}
            </div>

            <div className="p-4 border-t border-tw-border bg-black">
              <div className="relative">
                 <input 
                   type="text" 
                   placeholder="Send message as Host..." 
                   className="w-full bg-tw-card border border-tw-border rounded-lg p-3 text-sm text-white focus:border-freq-neon focus:outline-none transition-colors pr-10"
                   onKeyDown={(e) => {
                     if (e.key === 'Enter') {
                       // Add message logic here
                       e.currentTarget.value = '';
                     }
                   }}
                 />
                 <button className="absolute right-3 top-1/2 -translate-y-1/2 text-tw-text hover:text-white">
                    <FastForward className="w-4 h-4" />
                 </button>
              </div>
            </div>
      </div>
    </div>
  );
};

export default BroadcasterStudio;