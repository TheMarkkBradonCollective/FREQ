import React, { useState } from 'react';
import { 
  ArrowLeft, Upload, Music, ListMusic, Disc, Search, 
  Filter, MoreHorizontal, Play, Edit2, Trash2, Plus, 
  Check, X, FileAudio, FolderOpen
} from 'lucide-react';
import { AppView } from '../types';

interface MusicManagerProps {
  onBack: () => void;
}

// Mock Data Types
interface Track {
  id: string;
  title: string;
  artist: string;
  album: string;
  duration: string;
  genre: string;
  bpm: number;
  uploadedAt: string;
}

interface Playlist {
  id: string;
  name: string;
  trackCount: number;
  duration: string;
  color: string;
}

const MusicManager: React.FC<MusicManagerProps> = ({ onBack }) => {
  const [activeTab, setActiveTab] = useState<'TRACKS' | 'PLAYLISTS' | 'MIXES'>('TRACKS');
  const [tracks, setTracks] = useState<Track[]>([]);
  const [playlists, setPlaylists] = useState<Playlist[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  
  // Modal States
  const [showUploadModal, setShowUploadModal] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [editingTrack, setEditingTrack] = useState<Track | null>(null);

  // Edit Form State
  const [editForm, setEditForm] = useState<Partial<Track>>({});

  const handleEditClick = (track: Track) => {
    setEditingTrack(track);
    setEditForm(track);
    setShowEditModal(true);
  };

  const handleSaveEdit = () => {
    if (editingTrack) {
      setTracks(tracks.map(t => t.id === editingTrack.id ? { ...t, ...editForm } as Track : t));
      setShowEditModal(false);
      setEditingTrack(null);
    }
  };

  const handleDelete = (id: string) => {
    if (confirm('Are you sure you want to delete this track?')) {
      setTracks(tracks.filter(t => t.id !== id));
    }
  };

  const filteredTracks = tracks.filter(t => 
    t.title.toLowerCase().includes(searchTerm.toLowerCase()) || 
    t.artist.toLowerCase().includes(searchTerm.toLowerCase())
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
               <h1 className="text-2xl font-black tracking-tighter text-white">MUSIC MANAGER</h1>
               <div className="flex items-center gap-3 text-xs font-mono text-tw-text mt-1">
                 <span>{tracks.length} TRACKS</span>
                 <span>•</span>
                 <span>2.4 GB USED</span>
               </div>
            </div>
         </div>

         <div className="flex gap-3">
            <button 
              onClick={() => setShowUploadModal(true)}
              className="flex items-center gap-2 bg-freq-neon text-black px-4 py-2 rounded font-bold hover:bg-white transition-colors"
            >
               <Upload className="w-4 h-4" />
               <span className="hidden md:inline">UPLOAD</span>
            </button>
         </div>
      </div>

      <div className="flex flex-1 overflow-hidden">
        
        {/* Sidebar Nav */}
        <div className="w-64 border-r border-tw-border bg-tw-bg hidden md:flex flex-col p-4 gap-2">
           <button 
             onClick={() => setActiveTab('TRACKS')}
             className={`flex items-center gap-3 px-4 py-3 rounded-lg font-bold text-sm transition-all ${activeTab === 'TRACKS' ? 'bg-tw-hover text-white' : 'text-tw-text hover:text-white hover:bg-tw-card'}`}
           >
              <Music className="w-4 h-4" /> All Tracks
           </button>
           <button 
             onClick={() => setActiveTab('PLAYLISTS')}
             className={`flex items-center gap-3 px-4 py-3 rounded-lg font-bold text-sm transition-all ${activeTab === 'PLAYLISTS' ? 'bg-tw-hover text-white' : 'text-tw-text hover:text-white hover:bg-tw-card'}`}
           >
              <ListMusic className="w-4 h-4" /> Playlists
           </button>
           <button 
             onClick={() => setActiveTab('MIXES')}
             className={`flex items-center gap-3 px-4 py-3 rounded-lg font-bold text-sm transition-all ${activeTab === 'MIXES' ? 'bg-tw-hover text-white' : 'text-tw-text hover:text-white hover:bg-tw-card'}`}
           >
              <Disc className="w-4 h-4" /> Mixes & Sets
           </button>
           
           <div className="mt-8 px-4">
              <h3 className="text-xs font-mono font-bold text-tw-muted uppercase tracking-widest mb-4">Storage</h3>
              <div className="w-full h-2 bg-tw-card rounded-full overflow-hidden mb-2">
                 <div className="h-full bg-freq-electric w-[35%]"></div>
              </div>
              <p className="text-xs text-tw-text">3.5 GB of 10 GB Used</p>
           </div>
        </div>

        {/* Main Content */}
        <div className="flex-1 bg-black flex flex-col">
           
           {/* Toolbar */}
           <div className="p-4 border-b border-tw-border flex items-center justify-between gap-4">
              <div className="relative flex-1 max-w-md group">
                 <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-tw-text group-focus-within:text-freq-neon transition-colors" />
                 <input 
                   type="text" 
                   value={searchTerm}
                   onChange={(e) => setSearchTerm(e.target.value)}
                   placeholder="Search library..." 
                   className="w-full bg-tw-card border border-tw-border rounded-full py-2 pl-10 pr-4 text-sm text-white focus:outline-none focus:border-freq-neon transition-colors"
                 />
              </div>
              <button className="flex items-center gap-2 px-3 py-2 bg-tw-card border border-tw-border rounded-lg text-xs font-bold text-tw-text hover:text-white hover:border-tw-border transition-colors">
                 <Filter className="w-3 h-3" /> FILTER
              </button>
           </div>

           {/* Content Area */}
           <div className="flex-1 overflow-y-auto p-6 custom-scrollbar">
              
              {/* TRACKS VIEW */}
              {activeTab === 'TRACKS' && (
                <div className="space-y-1">
                   {/* Table Header */}
                   <div className="grid grid-cols-12 gap-4 px-4 py-2 text-xs font-mono font-bold text-tw-muted uppercase tracking-wider border-b border-tw-border">
                      <div className="col-span-4">Title</div>
                      <div className="col-span-3">Artist</div>
                      <div className="col-span-2">BPM</div>
                      <div className="col-span-1">Time</div>
                      <div className="col-span-2 text-right">Actions</div>
                   </div>

                   {filteredTracks.map((track) => (
                      <div key={track.id} className="grid grid-cols-12 gap-4 px-4 py-3 hover:bg-tw-card rounded-lg group items-center transition-colors border border-transparent hover:border-tw-border">
                         <div className="col-span-4 flex items-center gap-3">
                            <button className="w-8 h-8 rounded bg-tw-hover flex items-center justify-center text-tw-text group-hover:bg-freq-neon group-hover:text-black transition-colors">
                               <Play className="w-3 h-3 fill-current ml-0.5" />
                            </button>
                            <div className="min-w-0">
                               <h4 className="font-bold text-sm text-white truncate">{track.title}</h4>
                               <span className="text-xs text-tw-text inline md:hidden">{track.artist}</span>
                            </div>
                         </div>
                         <div className="col-span-3 text-sm text-tw-text font-medium hidden md:block truncate">{track.artist}</div>
                         <div className="col-span-2 text-xs font-mono text-tw-text hidden md:block">
                            <span className="bg-tw-card px-2 py-1 rounded border border-tw-border">{track.bpm}</span>
                         </div>
                         <div className="col-span-1 text-xs font-mono text-tw-text">{track.duration}</div>
                         <div className="col-span-2 flex items-center justify-end gap-2 opacity-0 group-hover:opacity-100 transition-opacity">
                            <button onClick={() => handleEditClick(track)} className="p-2 text-tw-text hover:text-white bg-tw-card rounded hover:bg-tw-hover transition-colors" title="Edit Metadata">
                               <Edit2 className="w-3 h-3" />
                            </button>
                            <button onClick={() => handleDelete(track.id)} className="p-2 text-tw-text hover:text-[#d6bcbc] bg-tw-card rounded hover:bg-tw-hover transition-colors" title="Delete">
                               <Trash2 className="w-3 h-3" />
                            </button>
                         </div>
                      </div>
                   ))}
                </div>
              )}

              {/* PLAYLISTS VIEW */}
              {activeTab === 'PLAYLISTS' && (
                 <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
                    {/* Create New Card */}
                    <div className="aspect-square border-2 border-dashed border-tw-border rounded-xl flex flex-col items-center justify-center cursor-pointer hover:border-freq-neon hover:bg-tw-card transition-all group">
                       <div className="w-16 h-16 rounded-full bg-tw-card flex items-center justify-center mb-4 group-hover:scale-110 transition-transform">
                          <Plus className="w-8 h-8 text-tw-text group-hover:text-freq-neon" />
                       </div>
                       <h3 className="font-bold text-tw-text group-hover:text-white">Create Playlist</h3>
                    </div>

                    {playlists.map((playlist) => (
                       <div key={playlist.id} className="aspect-square bg-tw-card border border-tw-border rounded-xl p-6 flex flex-col justify-between hover:border-tw-border transition-all cursor-pointer group relative overflow-hidden">
                          <div className={`absolute top-0 right-0 w-24 h-24 ${playlist.color} blur-3xl opacity-10 group-hover:opacity-20 transition-opacity rounded-full -mr-10 -mt-10 pointer-events-none`}></div>
                          
                          <div className="flex justify-between items-start">
                             <div className={`w-12 h-12 rounded-lg ${playlist.color} flex items-center justify-center text-black`}>
                                <ListMusic className="w-6 h-6" />
                             </div>
                             <button className="text-tw-text hover:text-white"><MoreHorizontal className="w-5 h-5" /></button>
                          </div>
                          
                          <div>
                             <h3 className="font-bold text-xl text-white mb-1 group-hover:text-freq-electric transition-colors">{playlist.name}</h3>
                             <p className="text-xs text-tw-text font-mono">{playlist.trackCount} Tracks • {playlist.duration}</p>
                          </div>
                       </div>
                    ))}
                 </div>
              )}

              {/* MIXES VIEW */}
              {activeTab === 'MIXES' && (
                 <div className="flex flex-col items-center justify-center h-full text-center border-2 border-dashed border-tw-border rounded-xl">
                    <Disc className="w-16 h-16 text-tw-muted mb-4" />
                    <h3 className="text-xl font-bold text-white mb-2">No Mixes Uploaded</h3>
                    <p className="text-tw-text max-w-sm mb-6">Upload long-form audio files (up to 4 hours) to broadcast pre-recorded sets.</p>
                    <button onClick={() => setShowUploadModal(true)} className="bg-tw-hover text-white px-6 py-2 rounded font-bold hover:bg-white hover:text-black transition-colors">
                       UPLOAD MIX
                    </button>
                 </div>
              )}

           </div>
        </div>
      </div>

      {/* UPLOAD MODAL */}
      {showUploadModal && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50 flex items-center justify-center p-6 animate-fade-in">
           <div className="bg-tw-bg border border-tw-border rounded-2xl w-full max-w-2xl p-8 relative shadow-2xl">
              <button 
                onClick={() => setShowUploadModal(false)}
                className="absolute top-4 right-4 text-tw-text hover:text-white transition-colors"
              >
                 <X className="w-6 h-6" />
              </button>

              <h2 className="text-2xl font-black text-white mb-6">UPLOAD MUSIC</h2>
              
              <div className="border-2 border-dashed border-tw-border rounded-xl p-12 flex flex-col items-center justify-center bg-tw-card hover:bg-tw-card hover:border-freq-neon transition-all cursor-pointer group mb-6">
                 <div className="w-20 h-20 bg-black rounded-full flex items-center justify-center mb-6 border border-tw-border group-hover:border-freq-neon group-hover:scale-110 transition-all">
                    <Upload className="w-8 h-8 text-tw-text group-hover:text-freq-neon" />
                 </div>
                 <h3 className="text-lg font-bold text-white mb-2">Drag & Drop Files Here</h3>
                 <p className="text-sm text-tw-text">Supports MP3, WAV, AIFF, FLAC (Max 50MB)</p>
                 <button className="mt-6 px-6 py-2 bg-tw-hover text-white rounded font-bold text-sm hover:bg-white hover:text-black transition-colors">
                    BROWSE FILES
                 </button>
              </div>

              <div className="flex justify-between items-center text-xs text-tw-text font-mono">
                 <div className="flex items-center gap-2">
                    <ShieldCheckIcon className="w-3 h-3" />
                    <span>Protected by Copyright ID</span>
                 </div>
                 <span>0% Uploaded</span>
              </div>
           </div>
        </div>
      )}

      {/* EDIT MODAL */}
      {showEditModal && editingTrack && (
         <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50 flex items-center justify-center p-6 animate-fade-in">
            <div className="bg-tw-bg border border-tw-border rounded-2xl w-full max-w-lg p-8 relative shadow-2xl">
               <button 
                 onClick={() => setShowEditModal(false)}
                 className="absolute top-4 right-4 text-tw-text hover:text-white transition-colors"
               >
                  <X className="w-6 h-6" />
               </button>

               <h2 className="text-xl font-bold text-white mb-6 flex items-center gap-2">
                  <Edit2 className="w-5 h-5 text-freq-electric" />
                  EDIT TRACK
               </h2>

               <div className="space-y-4">
                  <div>
                     <label className="block text-xs font-bold text-tw-text mb-1 uppercase">Title</label>
                     <input 
                       type="text" 
                       value={editForm.title || ''}
                       onChange={e => setEditForm({...editForm, title: e.target.value})}
                       className="w-full bg-black border border-tw-border rounded p-3 text-white focus:border-freq-electric focus:outline-none"
                     />
                  </div>
                  <div>
                     <label className="block text-xs font-bold text-tw-text mb-1 uppercase">Artist</label>
                     <input 
                       type="text" 
                       value={editForm.artist || ''}
                       onChange={e => setEditForm({...editForm, artist: e.target.value})}
                       className="w-full bg-black border border-tw-border rounded p-3 text-white focus:border-freq-electric focus:outline-none"
                     />
                  </div>
                  <div className="grid grid-cols-2 gap-4">
                     <div>
                        <label className="block text-xs font-bold text-tw-text mb-1 uppercase">Genre</label>
                        <input 
                          type="text" 
                          value={editForm.genre || ''}
                          onChange={e => setEditForm({...editForm, genre: e.target.value})}
                          className="w-full bg-black border border-tw-border rounded p-3 text-white focus:border-freq-electric focus:outline-none"
                        />
                     </div>
                     <div>
                        <label className="block text-xs font-bold text-tw-text mb-1 uppercase">BPM</label>
                        <input 
                          type="number" 
                          value={editForm.bpm || ''}
                          onChange={e => setEditForm({...editForm, bpm: parseInt(e.target.value)})}
                          className="w-full bg-black border border-tw-border rounded p-3 text-white focus:border-freq-electric focus:outline-none"
                        />
                     </div>
                  </div>
                  
                  <button 
                    onClick={handleSaveEdit}
                    className="w-full py-3 bg-white text-black font-bold rounded hover:bg-freq-electric transition-colors mt-4 flex items-center justify-center gap-2"
                  >
                     <Check className="w-4 h-4" /> SAVE CHANGES
                  </button>
               </div>
            </div>
         </div>
      )}

    </div>
  );
};

// Helper Icon Component
const ShieldCheckIcon = ({ className }: { className?: string }) => (
  <svg 
    xmlns="http://www.w3.org/2000/svg" 
    viewBox="0 0 24 24" 
    fill="none" 
    stroke="currentColor" 
    strokeWidth="2" 
    strokeLinecap="round" 
    strokeLinejoin="round" 
    className={className}
  >
    <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10" />
    <path d="m9 12 2 2 4-4" />
  </svg>
);

export default MusicManager;