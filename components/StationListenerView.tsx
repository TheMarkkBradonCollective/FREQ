import React, { useEffect, useRef, useState } from 'react';
import { Station, ChatMessage } from '../types';
import { MOCK_CHAT } from '../constants';
import AudioVisualizer from './AudioVisualizer';
import LiveShow from './LiveShow';
import { useAuth } from '../context/AuthContext';
import { gateInteraction } from '../lib/interactionGate';
import { 
  Play, Pause, Volume2, Heart, MessageCircle, 
  DollarSign, Share2, Calendar, Clock, Info, Mic2, Send, PlayCircle,
  Music, Crown, Shield, Flame, ThumbsUp, BarChart2, X, Download, ChevronDown, ChevronUp,
  ListMusic
} from 'lucide-react';

interface StationListenerViewProps {
  station: Station;
  onNeedSignIn: () => void;
}

type Tab = 'CHAT' | 'SCHEDULE' | 'REPLAYS' | 'ABOUT';

// Extended mock data for the enhanced view
const MOCK_POLL = {
  question: "Next Genre Switch?",
  options: [
    { label: "Deep House", votes: 45, percent: 45 },
    { label: "Drum & Bass", votes: 30, percent: 30 },
    { label: "Chillout", votes: 25, percent: 25 }
  ],
  isActive: true
};

const MOCK_REPLAYS = [
  { 
    id: 1, 
    title: "Midnight City Vibes Vol. 4", 
    date: "2 days ago", 
    duration: "1h 45m", 
    plays: 1240, 
    description: "Deep dive into 80s synth culture plus a guest mix.",
    timestamps: [
      { time: "00:00", label: "Intro & Weather Report" },
      { time: "15:30", label: "Track of the Week: TimeCop1983" },
      { time: "45:00", label: "Guest Mix: DJ Neon" },
      { time: "1:30:00", label: "Listener Q&A" }
    ]
  },
  { 
    id: 2, 
    title: "Interview with Gunship", 
    date: "5 days ago", 
    duration: "55m", 
    plays: 3500, 
    description: "Exclusive interview about their upcoming album.",
    timestamps: [
      { time: "00:00", label: "Intro" },
      { time: "05:00", label: "Interview Start" },
      { time: "30:00", label: "New Single Premiere" }
    ]
  },
  { 
    id: 3, 
    title: "Analog Dreams Sunday", 
    date: "1 week ago", 
    duration: "2h 10m", 
    plays: 980, 
    description: "Just music. No talk. Pure vibes.",
    timestamps: []
  },
];

const MOCK_HIGHLIGHTS = [
  { id: 101, title: "The Drop that Changed Everything", duration: "2:30", plays: 540 },
  { id: 102, title: "Funny Rant about AI Music", duration: "4:15", plays: 890 },
];

const QUICK_REACTIONS = ["🔥", "❤️", "💯", "👏"];

const StationListenerView: React.FC<StationListenerViewProps> = ({ station, onNeedSignIn }) => {
  const { user } = useAuth();
  const interact = () => gateInteraction(user, onNeedSignIn);
  const canWatchPremium = user?.billing.planId === 'pro';
  const [listenError, setListenError] = useState('');
  const [isPlaying, setIsPlaying] = useState(false);
  const [studioShow, setStudioShow] = useState(false);
  const audioRef = useRef<HTMLAudioElement>(null);
  const streamUrl =
    window.location.protocol === 'http:' || window.location.protocol === 'https:'
      ? `${window.location.origin}/live.mp3`
      : '';
  const [activeTab, setActiveTab] = useState<Tab>('CHAT');
  const [volume, setVolume] = useState(80);
  const [isFollowing, setIsFollowing] = useState(false);
  
  // Chat State
  const [requestMode, setRequestMode] = useState(false);
  const [poll, setPoll] = useState(MOCK_POLL);
  const [chatInput, setChatInput] = useState("");

  useEffect(() => {
    if (audioRef.current) audioRef.current.volume = volume / 100;
  }, [volume]);

  const togglePlayback = () => {
    const audio = audioRef.current;
    if (!audio || !streamUrl) {
      setIsPlaying((playing) => !playing);
      return;
    }
    if (isPlaying) {
      audio.pause();
      setIsPlaying(false);
      return;
    }
    setListenError('');
    void audio
      .play()
      .then(() => setIsPlaying(true))
      .catch(() => {
        setIsPlaying(false);
        setListenError('No live audio yet. The host has to go live from the FREQ app on this WiFi.');
      });
  };

  // Replay State
  const [expandedReplay, setExpandedReplay] = useState<number | null>(null);

  const renderBadge = (msg: ChatMessage) => {
    if (msg.isHost) return <Crown className="w-3 h-3 text-yellow-400 inline mr-1" fill="currentColor" />;
    if (msg.user === 'ModBot' || msg.user.includes('Mod')) return <Shield className="w-3 h-3 text-blue-400 inline mr-1" fill="currentColor" />;
    return null;
  };

  const renderTabContent = () => {
    switch (activeTab) {
      case 'CHAT':
        return (
          <div className="flex flex-col h-full relative">
            
            {/* Active Poll Widget */}
            {poll.isActive && !studioShow && (
              <div className="bg-zinc-900/80 border-b border-zinc-800 p-4 backdrop-blur-sm sticky top-0 z-10">
                <div className="flex items-center justify-between mb-3">
                  <div className="flex items-center gap-2 text-freq-neon font-mono text-xs font-bold uppercase tracking-wider">
                    <BarChart2 className="w-4 h-4" />
                    Live Poll
                  </div>
                  <span className="text-xs text-gray-500 font-mono">100 Votes</span>
                </div>
                <h4 className="text-sm font-bold text-white mb-3">{poll.question}</h4>
                <div className="space-y-2">
                  {poll.options.map((opt, i) => (
                    <div
                      key={i}
                      role="button"
                      tabIndex={0}
                      onClick={() => interact()}
                      onKeyDown={(e) => e.key === 'Enter' && interact()}
                      className="relative h-8 bg-black rounded overflow-hidden cursor-pointer group hover:bg-zinc-800 transition-colors"
                    >
                      <div 
                        className="absolute top-0 left-0 h-full bg-zinc-800 transition-all duration-1000 group-hover:bg-zinc-700" 
                        style={{ width: `${opt.percent}%` }}
                      />
                      <div className="absolute inset-0 flex items-center justify-between px-3">
                        <span className="text-xs font-bold relative z-10">{opt.label}</span>
                        <span className="text-xs font-mono text-gray-400 relative z-10">{opt.percent}%</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Chat Messages */}
            <div className="flex-1 overflow-y-auto p-4 space-y-4 pb-4">
               {MOCK_CHAT.map((msg) => (
                 <div key={msg.id} className="animate-fade-in group">
                   <div className="flex items-baseline gap-2">
                     <span className={`font-bold text-sm font-mono whitespace-nowrap ${msg.isHost ? 'text-yellow-400' : 'text-gray-400'}`}>
                        {renderBadge(msg)}
                        {msg.user}:
                     </span>
                     <span className="text-gray-200 text-sm leading-relaxed">{msg.text}</span>
                   </div>
                 </div>
               ))}
               
               {/* Mock Song Request Message */}
               {!studioShow && <div className="animate-fade-in flex items-baseline gap-2 bg-zinc-900/50 p-2 rounded border-l-2 border-freq-electric">
                  <span className="font-bold text-sm font-mono text-gray-400">Listener42:</span>
                  <div className="flex items-center gap-2 text-freq-electric text-sm">
                    <Music className="w-3 h-3" />
                    <span>Requested: <span className="font-bold text-white">Daft Punk - Veridis Quo</span></span>
                  </div>
               </div>}

               <div className="text-xs text-zinc-600 font-mono text-center py-4">
                 Welcome to the chat room. Be nice.
               </div>
            </div>

            {/* Interactions Area */}
            <div className="p-4 bg-gradient-to-t from-black via-black to-transparent space-y-3">
              
              {/* Quick Reactions */}
              <div className="flex gap-2 justify-center">
                 {QUICK_REACTIONS.map((emoji) => (
                   <button
                     key={emoji}
                     type="button"
                     onClick={() => interact()}
                     className="w-10 h-10 rounded-full bg-zinc-900/80 border border-zinc-800 hover:border-freq-neon hover:scale-110 hover:bg-zinc-800 transition-all text-lg flex items-center justify-center backdrop-blur"
                   >
                     {emoji}
                   </button>
                 ))}
              </div>

              {/* Input Area */}
              <div className="flex gap-2 items-end">
                 <div className={`flex-1 bg-zinc-900/90 backdrop-blur border rounded-2xl px-4 py-2 transition-colors relative flex items-center gap-2 ${requestMode ? 'border-freq-electric' : 'border-zinc-700 focus-within:border-freq-neon'}`}>
                   {requestMode && (
                     <div className="flex items-center gap-1 bg-freq-electric/10 text-freq-electric px-2 py-1 rounded text-xs font-bold whitespace-nowrap">
                       <Music className="w-3 h-3" />
                       REQUEST
                       <button onClick={() => setRequestMode(false)} className="hover:text-white"><X className="w-3 h-3 ml-1" /></button>
                     </div>
                   )}
                   <input 
                     type="text" 
                     value={chatInput}
                     onChange={(e) => setChatInput(e.target.value)}
                     className="bg-transparent w-full text-sm focus:outline-none text-white py-2" 
                     placeholder={
                       user
                         ? requestMode
                           ? 'Artist - Track Name'
                           : 'Say something...'
                         : 'Sign in to chat, react, and request songs'
                     }
                     onKeyDown={(e) => {
                       if (e.key === 'Enter' && chatInput.trim()) {
                         if (!interact()) return;
                         setChatInput('');
                         setRequestMode(false);
                       }
                     }}
                     readOnly={!user}
                     onFocus={() => {
                       if (!user) onNeedSignIn();
                     }}
                   />
                   
                   {!requestMode && !studioShow && (
                     <button
                       type="button"
                       onClick={() => interact() && setRequestMode(true)}
                       className="p-2 text-gray-500 hover:text-freq-electric transition-colors"
                       title="Request a Song"
                     >
                       <Music className="w-4 h-4" />
                     </button>
                   )}
                 </div>

                 <button
                   type="button"
                   onClick={() => {
                     if (!chatInput.trim()) {
                       if (!user) onNeedSignIn();
                       return;
                     }
                     if (!interact()) return;
                     setChatInput('');
                     setRequestMode(false);
                   }}
                   className={`p-3 rounded-full text-black font-bold transition-all shadow-lg hover:scale-105 ${requestMode ? 'bg-freq-electric hover:bg-white' : 'bg-freq-neon hover:bg-white'}`}
                 >
                   <Send className="w-5 h-5" />
                 </button>
              </div>
            </div>
          </div>
        );
      
      case 'SCHEDULE':
        return (
          <div className="p-6 space-y-6 animate-fade-in">
            <h3 className="font-mono font-bold text-gray-500 text-xs tracking-widest uppercase mb-4">Upcoming Broadcasts</h3>
            {[
              { day: 'TODAY', time: '10:00 PM', title: 'Late Night Lo-Fi', active: true },
              { day: 'WED', time: '09:00 PM', title: 'Guest Mix: DJ Sol', active: false },
              { day: 'FRI', time: '11:00 PM', title: 'Weekend Warmup', active: false },
            ].map((slot, i) => (
              <div key={i} className={`flex items-center justify-between p-4 rounded-lg border ${slot.active ? 'bg-zinc-900 border-freq-neon/50' : 'border-zinc-800'}`}>
                <div className="flex items-center gap-4">
                  <div className={`p-2 rounded-lg ${slot.active ? 'bg-freq-neon text-black' : 'bg-zinc-800 text-gray-500'}`}>
                    <Calendar className="w-5 h-5" />
                  </div>
                  <div>
                    <h4 className={`font-bold ${slot.active ? 'text-white' : 'text-gray-400'}`}>{slot.title}</h4>
                    <p className="text-xs font-mono text-gray-500">{slot.day} • {slot.time}</p>
                  </div>
                </div>
                {slot.active && <span className="text-xs font-bold text-freq-neon bg-freq-neon/10 px-2 py-1 rounded">NEXT</span>}
              </div>
            ))}
          </div>
        );

      case 'REPLAYS':
        return (
          <div className="p-6 space-y-8 animate-fade-in pb-20">
             
             {/* Past Shows Section */}
             <div>
               <h3 className="font-mono font-bold text-gray-500 text-xs tracking-widest uppercase mb-4 flex items-center gap-2">
                 <Clock className="w-4 h-4" /> Past Shows
               </h3>
               <div className="space-y-4">
                 {MOCK_REPLAYS.map((replay) => (
                   <div key={replay.id} className="bg-zinc-900/50 border border-zinc-800 rounded-lg overflow-hidden transition-all hover:border-zinc-700">
                      <div className="p-4 flex items-start gap-4">
                        <div className="w-12 h-12 bg-zinc-800 rounded flex flex-col items-center justify-center text-gray-400 border border-zinc-700 shrink-0">
                          <span className="text-[10px] font-bold uppercase">{replay.date.split(' ')[1]}</span>
                          <span className="text-lg font-bold text-white">{Math.floor(Math.random() * 30) + 1}</span>
                        </div>
                        
                        <div className="flex-1 min-w-0">
                          <h4 className="font-bold text-white truncate">{replay.title}</h4>
                          <div className="flex items-center gap-3 text-xs text-gray-500 font-mono mt-1">
                            <span>{replay.duration}</span>
                            <span className="w-1 h-1 bg-zinc-700 rounded-full"></span>
                            <span>{replay.plays.toLocaleString()} plays</span>
                          </div>
                          <p className="text-sm text-gray-400 mt-2 line-clamp-1">{replay.description}</p>
                        </div>

                        <div className="flex flex-col gap-2">
                          <button className="p-2 bg-freq-electric text-black rounded-full hover:bg-white transition-colors" title="Play">
                            <Play className="w-4 h-4 fill-current" />
                          </button>
                          <button className="p-2 text-gray-500 hover:text-white transition-colors" title="Download">
                             <Download className="w-4 h-4" />
                          </button>
                        </div>
                      </div>

                      {/* Action Bar / Timestamps Toggle */}
                      <div className="bg-black/40 px-4 py-2 flex items-center justify-between border-t border-zinc-800/50">
                         <button 
                           onClick={() => setExpandedReplay(expandedReplay === replay.id ? null : replay.id)}
                           className="flex items-center gap-2 text-xs font-mono font-bold text-gray-500 hover:text-freq-neon transition-colors"
                         >
                           <ListMusic className="w-3 h-3" />
                           {expandedReplay === replay.id ? 'HIDE TIMESTAMPS' : 'TIMESTAMPS'}
                           {expandedReplay === replay.id ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                         </button>
                      </div>

                      {/* Expandable Timestamps */}
                      {expandedReplay === replay.id && replay.timestamps.length > 0 && (
                        <div className="bg-black/60 p-4 border-t border-zinc-800/50 animate-fade-in">
                           <ul className="space-y-2">
                             {replay.timestamps.map((ts, idx) => (
                               <li key={idx} className="flex items-start gap-3 text-sm group cursor-pointer hover:bg-white/5 p-1 rounded">
                                 <span className="font-mono text-freq-electric text-xs mt-0.5">{ts.time}</span>
                                 <span className="text-gray-400 group-hover:text-white transition-colors">{ts.label}</span>
                               </li>
                             ))}
                           </ul>
                        </div>
                      )}
                      {expandedReplay === replay.id && replay.timestamps.length === 0 && (
                        <div className="bg-black/60 p-4 text-xs text-gray-600 font-mono text-center">No timestamps available.</div>
                      )}
                   </div>
                 ))}
               </div>
             </div>

             {/* Highlights Section */}
             <div>
                <h3 className="font-mono font-bold text-gray-500 text-xs tracking-widest uppercase mb-4 flex items-center gap-2">
                   <Flame className="w-4 h-4" /> Highlights
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {MOCK_HIGHLIGHTS.map((highlight) => (
                    <div key={highlight.id} className="bg-zinc-900/30 border border-zinc-800 hover:border-freq-alert/50 rounded-lg p-3 flex items-center gap-3 cursor-pointer group transition-all">
                       <div className="w-10 h-10 rounded bg-zinc-800 flex items-center justify-center text-freq-alert group-hover:bg-freq-alert group-hover:text-white transition-colors">
                          <Play className="w-4 h-4 fill-current" />
                       </div>
                       <div className="flex-1 min-w-0">
                          <h4 className="font-bold text-gray-300 text-sm group-hover:text-white truncate">{highlight.title}</h4>
                          <span className="text-xs font-mono text-gray-500">{highlight.duration} • {highlight.plays} views</span>
                       </div>
                    </div>
                  ))}
                </div>
             </div>

          </div>
        );

      case 'ABOUT':
        return (
          <div className="p-6 space-y-6 animate-fade-in">
            <div>
              <h3 className="font-mono font-bold text-gray-500 text-xs tracking-widest uppercase mb-2">About The Host</h3>
              <div className="flex items-center gap-3 mb-4">
                <div className="w-12 h-12 rounded-full overflow-hidden border border-zinc-700">
                  <img src={station.avatarUrl} alt={station.host} className="w-full h-full object-cover" />
                </div>
                <div>
                  <div className="font-bold text-white">{station.host}</div>
                  <div className="text-xs text-freq-electric">@producer_pro</div>
                </div>
              </div>
              <p className="text-gray-400 text-sm leading-relaxed border-l-2 border-zinc-800 pl-4">
                {station.description} Broadcasting live from the underground. Bringing you the best unreleased tracks and deep cuts from around the globe.
              </p>
            </div>
            
            <div>
               <h3 className="font-mono font-bold text-gray-500 text-xs tracking-widest uppercase mb-2">Genres</h3>
               <div className="flex gap-2">
                 {station.genre.split('/').map(g => (
                   <span key={g} className="px-3 py-1 bg-zinc-900 rounded border border-zinc-800 text-xs text-gray-300 font-mono">
                     {g.trim()}
                   </span>
                 ))}
               </div>
            </div>
          </div>
        );
    }
  };

  return (
    <div className="flex flex-col h-full bg-black">
      {/* Top Section / Header */}
      <div className="relative h-[45vh] min-h-[400px] flex flex-col items-center justify-center p-6 overflow-hidden">
        {/* Background Visualizer */}
        <div className="absolute inset-0 opacity-30 pointer-events-none">
          <AudioVisualizer isActive={isPlaying} barCount={60} color="#00f3ff" />
        </div>
        <div className="absolute inset-0 bg-gradient-to-b from-transparent via-black/20 to-black pointer-events-none" />

        <div className="relative z-10 flex flex-col items-center text-center max-w-2xl w-full">
           {streamUrl && <audio ref={audioRef} src={streamUrl} preload="none" />}
           <div className="w-40 h-40 md:w-56 md:h-56 rounded-xl shadow-[0_0_40px_rgba(0,0,0,0.5)] border-4 border-zinc-900/50 relative mb-6 group">
              <img src={station.avatarUrl} className="w-full h-full rounded-lg object-cover" />
              <div className="absolute -bottom-3 left-1/2 -translate-x-1/2 px-4 py-1 bg-freq-black rounded-full border border-freq-alert/30 flex items-center gap-2 whitespace-nowrap shadow-lg">
                 <span className="w-2 h-2 bg-freq-alert rounded-full animate-pulse"></span>
                 <span className="text-xs font-black text-white tracking-wider">LIVE</span>
                 <span className="text-xs font-mono text-gray-400 border-l border-zinc-800 pl-2 ml-1">{station.listeners.toLocaleString()} LISTENING</span>
              </div>
           </div>

           <h1 className="text-3xl md:text-5xl font-black text-white mb-2 tracking-tight">{station.name}</h1>
           <p className="text-freq-electric font-mono text-sm tracking-widest uppercase mb-4">@{station.host}</p>
           {station.premiumStream && (
             <div className="w-full max-w-xl mb-6 rounded-xl border border-freq-electric/40 overflow-hidden bg-zinc-950">
               {canWatchPremium ? (
                 <div className="aspect-video flex flex-col items-center justify-center bg-gradient-to-br from-zinc-900 to-black p-6">
                   <span className="text-xs font-mono text-freq-neon mb-2">PREMIUM VIDEO</span>
                   <p className="text-white font-black text-2xl">{station.name}</p>
                   <p className="text-gray-400 text-sm mt-2">Camera and station design from the host&apos;s FREQ Studio.</p>
                 </div>
               ) : (
                 <div className="p-6 text-center">
                   <p className="font-black text-white">Premium stream</p>
                   <p className="text-sm text-gray-400 mt-2">You can still listen. Only premium members can watch the video and custom station.</p>
                 </div>
               )}
             </div>
           )}

           {/* Main Controls */}
           <div className="flex items-center gap-6 mb-8 w-full justify-center">
             <button
                type="button"
                onClick={() => {
                  if (!interact()) return;
                  setIsFollowing(!isFollowing);
                }}
                className={`p-3 rounded-full border transition-all ${isFollowing ? 'bg-freq-alert border-freq-alert text-white' : 'bg-black/50 border-zinc-700 text-gray-400 hover:text-white hover:border-white'}`}
                title={user ? 'Follow' : 'Sign in to follow'}
             >
               <Heart className={`w-6 h-6 ${isFollowing ? 'fill-current' : ''}`} />
             </button>

             <button 
               onClick={togglePlayback}
               className="w-16 h-16 md:w-20 md:h-20 bg-white rounded-full flex items-center justify-center text-black hover:scale-105 transition-transform shadow-[0_0_30px_rgba(255,255,255,0.2)]"
             >
               {isPlaying ? <Pause className="w-8 h-8 md:w-10 md:h-10 fill-black" /> : <Play className="w-8 h-8 md:w-10 md:h-10 fill-black ml-1" />}
             </button>

             <button
               type="button"
               onClick={() => interact()}
               className="p-3 rounded-full bg-black/50 border border-zinc-700 text-gray-400 hover:text-freq-neon hover:border-freq-neon transition-colors"
               title={user ? 'Support' : 'Sign in to tip'}
             >
               <DollarSign className="w-6 h-6" />
             </button>
           </div>
           {listenError && <p className="text-xs text-freq-alert mb-4 max-w-sm">{listenError}</p>}
           {streamUrl && !listenError && (
             <p className="text-[11px] font-mono text-gray-500 mb-4">Same WiFi plays the host&apos;s live mix.</p>
           )}
           
           {/* Volume Slider (Subtle) */}
           <div className="flex items-center gap-3 w-48 opacity-0 group-hover:opacity-100 hover:opacity-100 transition-opacity duration-500">
              <Volume2 className="w-4 h-4 text-gray-500" />
              <input 
                type="range" 
                value={volume} 
                onChange={(e) => setVolume(Number(e.target.value))}
                className="w-full h-1 bg-zinc-800 rounded-full appearance-none accent-white cursor-pointer" 
              />
           </div>
        </div>
      </div>

      <LiveShow onAvailability={setStudioShow} onNeedSignIn={onNeedSignIn} signedIn={Boolean(user)} />

      {/* Tabs Navigation */}
      <div className="flex items-center justify-center border-b border-zinc-800 bg-black sticky top-0 z-20">
         {(['CHAT', 'SCHEDULE', 'REPLAYS', 'ABOUT'] as Tab[]).map((tab) => (
           <button
             key={tab}
             onClick={() => setActiveTab(tab)}
             className={`px-6 py-4 text-xs font-bold font-mono tracking-widest border-b-2 transition-colors ${activeTab === tab ? 'border-freq-neon text-white' : 'border-transparent text-zinc-500 hover:text-zinc-300'}`}
           >
             {tab}
           </button>
         ))}
      </div>

      {/* Tab Content Area */}
      <div className="flex-1 overflow-hidden bg-freq-panel">
         <div className="h-full overflow-y-auto custom-scrollbar">
           {renderTabContent()}
         </div>
      </div>
    </div>
  );
};

export default StationListenerView;