import React, { useState } from 'react';
import { 
  ArrowLeft, Volume2, MessageSquare, ShieldAlert, Globe, User, 
  Save, Lock, Sliders, Mic2, AlertTriangle, Radio, EyeOff, CheckCircle
} from 'lucide-react';
import StreamSettingsPanel from './StreamSettingsPanel';
import SiteSongRequestsCard from './SiteSongRequestsCard';

interface SettingsViewProps {
  onBack: () => void;
}

type SettingsTab = 'STREAM' | 'ACCOUNT' | 'AUDIO' | 'CHAT' | 'COPYRIGHT' | 'GEO';

const SettingsView: React.FC<SettingsViewProps> = ({ onBack }) => {
  const [activeTab, setActiveTab] = useState<SettingsTab>('STREAM');
  const [saved, setSaved] = useState(false);

  // Mock Form State
  const [bitrate, setBitrate] = useState('192');
  const [latency, setLatency] = useState('NORMAL');
  const [geoBlockedCountries, setGeoBlockedCountries] = useState(['North Korea', 'Russia']);
  const [automodLevel, setAutomodLevel] = useState(2); // 0-3

  const handleSave = () => {
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  };

  const Toggle = ({ checked, onChange }: { checked: boolean, onChange: (v: boolean) => void }) => (
    <label className="relative inline-flex items-center cursor-pointer">
      <input type="checkbox" className="sr-only peer" checked={checked} onChange={e => onChange(e.target.checked)} />
      <div className="w-11 h-6 bg-tw-hover peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-tw-border after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-freq-neon"></div>
    </label>
  );

  return (
    <div className="flex flex-col h-[calc(100vh-64px)] bg-black animate-fade-in font-sans text-white">
      
      {/* Header */}
      <div className="flex items-center justify-between p-6 border-b border-tw-border bg-tw-bg">
         <div className="flex items-center gap-4">
            <button 
              onClick={onBack}
              className="p-2 rounded-full hover:bg-tw-hover transition-colors text-tw-text hover:text-white"
            >
              <ArrowLeft className="w-6 h-6" />
            </button>
            <div>
               <h1 className="text-2xl font-black tracking-tighter text-white flex items-center gap-2">
                 SETTINGS
               </h1>
               <p className="text-xs font-mono text-tw-text mt-1">Configure your station and account preferences.</p>
            </div>
         </div>
         
         <button 
            onClick={handleSave}
            className={`px-6 py-2 rounded font-bold text-sm transition-all flex items-center gap-2 ${saved ? 'bg-tw-purple text-white' : 'bg-white text-black hover:bg-freq-neon'}`}
         >
            {saved ? <CheckCircle className="w-4 h-4" /> : <Save className="w-4 h-4" />}
            {saved ? 'SAVED' : 'SAVE CHANGES'}
         </button>
      </div>

      <div className="flex flex-1 overflow-hidden">
        
        {/* Sidebar Nav */}
        <div className="w-64 border-r border-tw-border bg-tw-bg hidden md:flex flex-col p-4 gap-2">
           <button 
             onClick={() => setActiveTab('STREAM')}
             className={`flex items-center gap-3 px-4 py-3 rounded-lg font-bold text-sm transition-all ${activeTab === 'STREAM' ? 'bg-tw-hover text-white' : 'text-tw-text hover:text-white hover:bg-tw-card'}`}
           >
              <Radio className="w-4 h-4" /> Stream (web config)
           </button>
           <button 
             onClick={() => setActiveTab('ACCOUNT')}
             className={`flex items-center gap-3 px-4 py-3 rounded-lg font-bold text-sm transition-all ${activeTab === 'ACCOUNT' ? 'bg-tw-hover text-white' : 'text-tw-text hover:text-white hover:bg-tw-card'}`}
           >
              <User className="w-4 h-4" /> Account
           </button>
           <button 
             onClick={() => setActiveTab('AUDIO')}
             className={`flex items-center gap-3 px-4 py-3 rounded-lg font-bold text-sm transition-all ${activeTab === 'AUDIO' ? 'bg-tw-hover text-white' : 'text-tw-text hover:text-white hover:bg-tw-card'}`}
           >
              <Sliders className="w-4 h-4" /> Audio Quality
           </button>
           <button 
             onClick={() => setActiveTab('CHAT')}
             className={`flex items-center gap-3 px-4 py-3 rounded-lg font-bold text-sm transition-all ${activeTab === 'CHAT' ? 'bg-tw-hover text-white' : 'text-tw-text hover:text-white hover:bg-tw-card'}`}
           >
              <MessageSquare className="w-4 h-4" /> Chat Controls
           </button>
           <button 
             onClick={() => setActiveTab('COPYRIGHT')}
             className={`flex items-center gap-3 px-4 py-3 rounded-lg font-bold text-sm transition-all ${activeTab === 'COPYRIGHT' ? 'bg-tw-hover text-white' : 'text-tw-text hover:text-white hover:bg-tw-card'}`}
           >
              <ShieldAlert className="w-4 h-4" /> Copyright Tools
           </button>
           <button 
             onClick={() => setActiveTab('GEO')}
             className={`flex items-center gap-3 px-4 py-3 rounded-lg font-bold text-sm transition-all ${activeTab === 'GEO' ? 'bg-tw-hover text-white' : 'text-tw-text hover:text-white hover:bg-tw-card'}`}
           >
              <Globe className="w-4 h-4" /> Geo-blocking
           </button>
        </div>

        {/* Main Content */}
        <div className="flex-1 bg-black overflow-y-auto p-6 custom-scrollbar">

           {activeTab === 'STREAM' && (
             <div className="mx-auto max-w-2xl space-y-6">
               <SiteSongRequestsCard />
               <StreamSettingsPanel />
             </div>
           )}
           
           {/* ACCOUNT TAB */}
           {activeTab === 'ACCOUNT' && (
              <div className="max-w-2xl mx-auto space-y-8 animate-fade-in">
                 <div className="bg-tw-card border border-tw-border rounded-xl p-6">
                    <h3 className="text-lg font-bold text-white mb-6">Profile Details</h3>
                    <div className="space-y-4">
                       <div className="flex items-center gap-4 mb-6">
                          <div className="w-20 h-20 rounded-full bg-tw-hover border-2 border-dashed border-tw-border flex items-center justify-center text-tw-text cursor-pointer hover:border-freq-neon hover:text-white">
                             <User className="w-8 h-8" />
                          </div>
                          <div>
                             <button className="text-xs font-bold bg-white text-black px-3 py-1 rounded mb-2 hover:bg-tw-border">Change Avatar</button>
                             <p className="text-[10px] text-tw-text">Max file size: 5MB</p>
                          </div>
                       </div>
                       <div>
                          <label className="block text-xs font-bold text-tw-text mb-1 uppercase">Display Name</label>
                          <input type="text" defaultValue="DJ Cypher" className="w-full bg-black border border-tw-border rounded p-3 text-white focus:border-freq-neon focus:outline-none" />
                       </div>
                       <div>
                          <label className="block text-xs font-bold text-tw-text mb-1 uppercase">Email Address</label>
                          <input type="email" defaultValue="cypher@freq.fm" className="w-full bg-black border border-tw-border rounded p-3 text-white focus:border-freq-neon focus:outline-none" />
                       </div>
                    </div>
                 </div>

                 <div className="bg-tw-card border border-tw-border rounded-xl p-6">
                    <h3 className="text-lg font-bold text-white mb-6 flex items-center gap-2">
                       <Lock className="w-5 h-5 text-tw-text" /> Security
                    </h3>
                    <div className="flex items-center justify-between py-4 border-b border-tw-border">
                       <div>
                          <h4 className="font-bold text-white">Two-Factor Authentication</h4>
                          <p className="text-xs text-tw-text">Add an extra layer of security to your account.</p>
                       </div>
                       <Toggle checked={true} onChange={() => {}} />
                    </div>
                    <div className="pt-4">
                       <button className="text-sm font-bold text-freq-alert hover:underline">Delete Account</button>
                    </div>
                 </div>
              </div>
           )}

           {/* AUDIO TAB */}
           {activeTab === 'AUDIO' && (
              <div className="max-w-2xl mx-auto space-y-6 animate-fade-in">
                 <div className="bg-tw-card border border-tw-border rounded-xl p-6">
                    <h3 className="text-lg font-bold text-white mb-6 flex items-center gap-2">
                       <Radio className="w-5 h-5 text-freq-electric" /> Stream Quality
                    </h3>
                    
                    <div className="space-y-6">
                       <div>
                          <label className="block text-xs font-bold text-tw-text mb-2 uppercase">Audio Bitrate</label>
                          <div className="grid grid-cols-3 gap-3">
                             {['128', '192', '320'].map((rate) => (
                                <button 
                                  key={rate}
                                  onClick={() => setBitrate(rate)}
                                  className={`py-3 px-4 rounded border font-mono font-bold transition-all ${bitrate === rate ? 'bg-freq-electric text-black border-freq-electric' : 'bg-black text-tw-text border-tw-border hover:border-tw-border'}`}
                                >
                                   {rate} kbps
                                </button>
                             ))}
                          </div>
                          <p className="text-xs text-tw-text mt-2">
                             {bitrate === '320' ? 'Highest fidelity. Requires good internet connection.' : 'Balanced quality for standard connections.'}
                          </p>
                       </div>

                       <div className="flex items-center justify-between">
                          <div>
                             <h4 className="font-bold text-white">Audio Normalization</h4>
                             <p className="text-xs text-tw-text">Automatically adjust volume levels.</p>
                          </div>
                          <Toggle checked={true} onChange={() => {}} />
                       </div>
                    </div>
                 </div>

                 <div className="bg-tw-card border border-tw-border rounded-xl p-6">
                     <h3 className="text-lg font-bold text-white mb-6 flex items-center gap-2">
                       <Mic2 className="w-5 h-5 text-freq-neon" /> Latency Settings
                    </h3>
                    <div className="space-y-4">
                       {[
                          { id: 'LOW', label: 'Low Latency', desc: 'Best for real-time interaction (chat). Quality may vary.' },
                          { id: 'NORMAL', label: 'Normal Latency', desc: 'Best for music quality. 10-15s delay.' }
                       ].map((mode) => (
                          <div 
                             key={mode.id}
                             onClick={() => setLatency(mode.id)}
                             className={`p-4 rounded border cursor-pointer flex items-center gap-4 transition-all ${latency === mode.id ? 'bg-tw-hover border-freq-neon' : 'bg-black border-tw-border hover:border-tw-border'}`}
                          >
                             <div className={`w-5 h-5 rounded-full border-2 flex items-center justify-center ${latency === mode.id ? 'border-freq-neon' : 'border-tw-border'}`}>
                                {latency === mode.id && <div className="w-2.5 h-2.5 rounded-full bg-freq-neon"></div>}
                             </div>
                             <div>
                                <h4 className={`font-bold ${latency === mode.id ? 'text-white' : 'text-tw-text'}`}>{mode.label}</h4>
                                <p className="text-xs text-tw-text">{mode.desc}</p>
                             </div>
                          </div>
                       ))}
                    </div>
                 </div>
              </div>
           )}

           {/* CHAT TAB */}
           {activeTab === 'CHAT' && (
              <div className="max-w-2xl mx-auto space-y-6 animate-fade-in">
                 <div className="bg-tw-card border border-tw-border rounded-xl p-6">
                    <h3 className="text-lg font-bold text-white mb-6 flex items-center gap-2">
                       <ShieldAlert className="w-5 h-5 text-freq-neon" /> Moderation
                    </h3>

                    <div className="mb-8">
                       <div className="flex justify-between mb-2">
                          <label className="text-xs font-bold text-tw-text uppercase">AutoMod Sensitivity</label>
                          <span className="text-xs font-bold text-freq-neon">{['Off', 'Low', 'Medium', 'High'][automodLevel]}</span>
                       </div>
                       <input 
                         type="range" 
                         min="0" max="3" 
                         value={automodLevel}
                         onChange={(e) => setAutomodLevel(parseInt(e.target.value))}
                         className="w-full h-2 bg-tw-hover rounded-lg appearance-none cursor-pointer accent-freq-neon"
                       />
                       <p className="text-xs text-tw-text mt-2">
                          Level {automodLevel}: {
                             automodLevel === 0 ? "No filtering." :
                             automodLevel === 1 ? "Filters severe slurs only." :
                             automodLevel === 2 ? "Filters profanity and spam." :
                             "Strict filtering. Holds questionable messages."
                          }
                       </p>
                    </div>

                    <div className="space-y-4">
                       <div className="flex items-center justify-between p-3 bg-black/40 rounded border border-tw-border">
                          <div>
                             <h4 className="font-bold text-white">Followers-Only Chat</h4>
                             <p className="text-xs text-tw-text">Only users who follow you can chat.</p>
                          </div>
                          <Toggle checked={false} onChange={() => {}} />
                       </div>
                       <div className="flex items-center justify-between p-3 bg-black/40 rounded border border-tw-border">
                          <div>
                             <h4 className="font-bold text-white">Block Links</h4>
                             <p className="text-xs text-tw-text">Automatically delete messages with URLs.</p>
                          </div>
                          <Toggle checked={true} onChange={() => {}} />
                       </div>
                    </div>
                 </div>

                 <div className="bg-tw-card border border-tw-border rounded-xl p-6">
                    <h3 className="text-lg font-bold text-white mb-4">Blocked Words</h3>
                    <textarea 
                      placeholder="Enter words to block, separated by commas..."
                      className="w-full bg-black border border-tw-border rounded p-4 text-sm text-white focus:border-freq-neon focus:outline-none h-32 resize-none"
                    />
                 </div>
              </div>
           )}

           {/* COPYRIGHT TAB */}
           {activeTab === 'COPYRIGHT' && (
              <div className="max-w-2xl mx-auto space-y-6 animate-fade-in">
                 <div className="bg-tw-card border border-tw-border rounded-xl p-6">
                    <div className="flex items-center gap-3 mb-6 p-4 bg-freq-alert/10 border border-freq-alert/20 rounded-lg">
                       <AlertTriangle className="w-6 h-6 text-freq-alert" />
                       <div>
                          <h3 className="font-bold text-freq-alert text-sm">Content ID is Active</h3>
                          <p className="text-xs text-tw-text">Your stream is being monitored for copyright infringement.</p>
                       </div>
                    </div>

                    <div className="space-y-4">
                       <div className="flex items-center justify-between p-3 bg-black/40 rounded border border-tw-border">
                          <div>
                             <h4 className="font-bold text-white">Allow Remixes</h4>
                             <p className="text-xs text-tw-text">Permit listeners to clip and remix your audio.</p>
                          </div>
                          <Toggle checked={true} onChange={() => {}} />
                       </div>
                       <div className="flex items-center justify-between p-3 bg-black/40 rounded border border-tw-border">
                          <div>
                             <h4 className="font-bold text-white">Archive Protection</h4>
                             <p className="text-xs text-tw-text">Automatically mute copyrighted segments in VODs.</p>
                          </div>
                          <Toggle checked={true} onChange={() => {}} />
                       </div>
                    </div>
                 </div>

                 <div className="bg-tw-card border border-tw-border rounded-xl p-6">
                    <h3 className="text-lg font-bold text-white mb-4">Whitelisted Tracks</h3>
                    <p className="text-xs text-tw-text mb-4">Upload licenses for tracks you have permission to play.</p>
                    <button className="w-full py-8 border-2 border-dashed border-tw-border rounded-lg flex flex-col items-center justify-center text-tw-text hover:border-freq-neon hover:text-white hover:bg-black transition-colors">
                       <Save className="w-6 h-6 mb-2" />
                       <span className="text-sm font-bold">Upload License PDF/JPG</span>
                    </button>
                 </div>
              </div>
           )}

           {/* GEO TAB */}
           {activeTab === 'GEO' && (
              <div className="max-w-2xl mx-auto space-y-6 animate-fade-in">
                 <div className="bg-tw-card border border-tw-border rounded-xl p-6">
                    <h3 className="text-lg font-bold text-white mb-6 flex items-center gap-2">
                       <Globe className="w-5 h-5 text-freq-neon" /> Regional Restrictions
                    </h3>
                    
                    <div className="space-y-4">
                       <div className="p-4 bg-black rounded border border-tw-border">
                          <label className="text-xs font-bold text-tw-text uppercase block mb-2">Blocked Countries</label>
                          <div className="flex flex-wrap gap-2 mb-3">
                             {geoBlockedCountries.map(c => (
                                <span key={c} className="bg-tw-hover text-white text-xs px-2 py-1 rounded flex items-center gap-1">
                                   {c} <button onClick={() => setGeoBlockedCountries(geoBlockedCountries.filter(x => x !== c))} className="hover:text-[#d6bcbc]"><EyeOff className="w-3 h-3" /></button>
                                </span>
                             ))}
                          </div>
                          <div className="flex gap-2">
                             <input type="text" placeholder="Add country..." className="flex-1 bg-tw-card border border-tw-border rounded p-2 text-sm text-white focus:border-freq-neon focus:outline-none" />
                             <button className="px-4 py-2 bg-tw-purple text-black font-bold rounded text-xs hover:bg-white transition-colors">BLOCK</button>
                          </div>
                       </div>
                       
                       <div className="text-xs text-tw-text flex items-start gap-2">
                          <AlertTriangle className="w-4 h-4 text-freq-neon shrink-0" />
                          <p>
                             Blocking regions may affect your discoverability and listener stats. 
                             Only use this if required by licensing agreements.
                          </p>
                       </div>
                    </div>
                 </div>
              </div>
           )}

        </div>
      </div>
    </div>
  );
};

export default SettingsView;