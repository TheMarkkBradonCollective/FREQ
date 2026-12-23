import React, { useState } from 'react';
import { 
  Calendar as CalendarIcon, Clock, Bell, Repeat, Music, Check, 
  ChevronLeft, ChevronRight, Plus, ArrowLeft, Trash2, Smartphone 
} from 'lucide-react';
import { AppView } from '../types';

interface ShowSchedulerProps {
  onBack: () => void;
}

interface ScheduledShow {
  id: string;
  title: string;
  date: string; // YYYY-MM-DD
  time: string;
  duration: string;
  isRecurring: boolean;
  recurrenceType?: 'DAILY' | 'WEEKLY';
  autoPlay: boolean;
  playlistName?: string;
}

const ShowScheduler: React.FC<ShowSchedulerProps> = ({ onBack }) => {
  const [selectedDate, setSelectedDate] = useState<Date>(new Date());
  const [schedule, setSchedule] = useState<ScheduledShow[]>([]);
  const [showForm, setShowForm] = useState(false);
  
  // Form State
  const [formData, setFormData] = useState({
    title: '',
    time: '20:00',
    duration: '60',
    isRecurring: false,
    recurrenceType: 'WEEKLY',
    autoPlay: false,
    playlistName: '',
    notifyFollowers: true
  });

  // Calendar Helpers
  const daysInMonth = new Date(selectedDate.getFullYear(), selectedDate.getMonth() + 1, 0).getDate();
  const firstDayOfMonth = new Date(selectedDate.getFullYear(), selectedDate.getMonth(), 1).getDay();
  const monthName = selectedDate.toLocaleString('default', { month: 'long' });
  const year = selectedDate.getFullYear();

  const handlePrevMonth = () => {
    setSelectedDate(new Date(selectedDate.getFullYear(), selectedDate.getMonth() - 1, 1));
  };

  const handleNextMonth = () => {
    setSelectedDate(new Date(selectedDate.getFullYear(), selectedDate.getMonth() + 1, 1));
  };

  const handleDateClick = (day: number) => {
    setSelectedDate(new Date(selectedDate.getFullYear(), selectedDate.getMonth(), day));
    setShowForm(false);
  };

  const handleSave = () => {
    const newShow: ScheduledShow = {
      id: Math.random().toString(36).substr(2, 9),
      title: formData.title || 'Untitled Show',
      date: selectedDate.toISOString().split('T')[0], // Simple YYYY-MM-DD
      time: formData.time,
      duration: `${formData.duration}m`,
      isRecurring: formData.isRecurring,
      recurrenceType: formData.isRecurring ? formData.recurrenceType as any : undefined,
      autoPlay: formData.autoPlay,
      playlistName: formData.autoPlay ? (formData.playlistName || 'Default Playlist') : undefined
    };
    
    setSchedule([...schedule, newShow]);
    setShowForm(false);
    // Reset minimal form data
    setFormData({...formData, title: '', autoPlay: false, isRecurring: false});
  };

  const currentMonthShows = schedule.filter(s => {
    const d = new Date(s.date);
    return d.getMonth() === selectedDate.getMonth() && d.getFullYear() === selectedDate.getFullYear();
  });

  const selectedDayShows = currentMonthShows.filter(s => {
     return new Date(s.date).getDate() === selectedDate.getDate();
  });

  return (
    <div className="p-6 max-w-7xl mx-auto h-[calc(100vh-64px)] overflow-y-auto animate-fade-in custom-scrollbar">
      
      {/* Header */}
      <div className="flex items-center gap-4 mb-8">
        <button 
          onClick={onBack}
          className="p-2 rounded-full hover:bg-tw-hover transition-colors text-tw-text hover:text-white"
        >
          <ArrowLeft className="w-6 h-6" />
        </button>
        <div>
           <h1 className="text-3xl font-black text-white tracking-tighter">SHOW SCHEDULER</h1>
           <p className="text-tw-text font-mono text-sm">Plan your frequency. Automate your sound.</p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        
        {/* LEFT: Calendar View (7 cols) */}
        <div className="lg:col-span-7 bg-tw-card border border-tw-border rounded-xl p-6 h-fit">
           <div className="flex items-center justify-between mb-6">
              <h2 className="text-xl font-bold text-white flex items-center gap-2">
                 <CalendarIcon className="w-5 h-5 text-freq-neon" />
                 {monthName} <span className="text-tw-text">{year}</span>
              </h2>
              <div className="flex gap-2">
                <button onClick={handlePrevMonth} className="p-2 hover:bg-tw-hover rounded text-tw-text hover:text-white"><ChevronLeft className="w-5 h-5" /></button>
                <button onClick={handleNextMonth} className="p-2 hover:bg-tw-hover rounded text-tw-text hover:text-white"><ChevronRight className="w-5 h-5" /></button>
              </div>
           </div>

           {/* Calendar Grid */}
           <div className="grid grid-cols-7 gap-2 mb-2 text-center">
              {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(day => (
                <div key={day} className="text-xs font-mono font-bold text-tw-text uppercase py-2">{day}</div>
              ))}
           </div>
           <div className="grid grid-cols-7 gap-2">
              {Array.from({ length: firstDayOfMonth }).map((_, i) => (
                <div key={`empty-${i}`} className="aspect-square"></div>
              ))}
              {Array.from({ length: daysInMonth }).map((_, i) => {
                const day = i + 1;
                const isSelected = day === selectedDate.getDate();
                const hasEvent = currentMonthShows.some(s => new Date(s.date).getDate() === day);
                
                return (
                  <button 
                    key={day}
                    onClick={() => handleDateClick(day)}
                    className={`aspect-square rounded-lg relative flex flex-col items-center justify-center transition-all border ${
                      isSelected 
                        ? 'bg-freq-neon text-black border-freq-neon shadow-none' 
                        : 'bg-tw-card border-tw-border hover:border-tw-border text-white'
                    }`}
                  >
                    <span className={`text-sm font-bold ${isSelected ? 'text-black' : ''}`}>{day}</span>
                    {hasEvent && (
                      <div className="flex gap-1 mt-1">
                        <div className={`w-1 h-1 rounded-full ${isSelected ? 'bg-black' : 'bg-freq-electric'}`}></div>
                      </div>
                    )}
                  </button>
                );
              })}
           </div>
        </div>

        {/* RIGHT: Agenda & Form (5 cols) */}
        <div className="lg:col-span-5 flex flex-col gap-6">
           
           {/* Agenda / List */}
           {!showForm ? (
             <div className="bg-tw-card border border-tw-border rounded-xl p-6 flex-1 min-h-[400px] flex flex-col">
                <div className="flex justify-between items-center mb-6">
                   <div>
                     <h3 className="text-lg font-bold text-white">
                        {selectedDate.toLocaleDateString('default', { weekday: 'long', month: 'long', day: 'numeric' })}
                     </h3>
                     <p className="text-xs text-tw-text font-mono mt-1">{selectedDayShows.length} Scheduled Shows</p>
                   </div>
                   <button 
                     onClick={() => setShowForm(true)}
                     className="bg-white text-black px-4 py-2 rounded font-bold text-sm hover:bg-freq-neon transition-colors flex items-center gap-2 shadow-lg"
                   >
                     <Plus className="w-4 h-4" /> ADD SHOW
                   </button>
                </div>

                <div className="flex-1 space-y-3 overflow-y-auto pr-2 custom-scrollbar">
                   {selectedDayShows.length === 0 ? (
                     <div className="h-full flex flex-col items-center justify-center text-tw-text border-2 border-dashed border-tw-border rounded-lg bg-black/20">
                        <CalendarIcon className="w-8 h-8 mb-2 opacity-50" />
                        <p className="text-sm">No shows scheduled.</p>
                     </div>
                   ) : (
                     selectedDayShows.map(show => (
                       <div key={show.id} className="p-4 bg-black border border-tw-border rounded-lg group hover:border-tw-border transition-colors">
                          <div className="flex justify-between items-start mb-2">
                             <h4 className="font-bold text-white">{show.title}</h4>
                             <button className="text-tw-muted hover:text-[#d6bcbc] transition-colors"><Trash2 className="w-4 h-4" /></button>
                          </div>
                          <div className="flex items-center gap-4 text-xs font-mono text-tw-text">
                             <span className="flex items-center gap-1"><Clock className="w-3 h-3" /> {show.time} ({show.duration})</span>
                             {show.isRecurring && (
                               <span className="flex items-center gap-1 text-freq-electric"><Repeat className="w-3 h-3" /> {show.recurrenceType}</span>
                             )}
                          </div>
                          {show.autoPlay && (
                             <div className="mt-3 text-xs bg-tw-card p-2 rounded border border-tw-border flex items-center gap-2 text-white">
                                <Music className="w-3 h-3 text-freq-neon" />
                                Auto-Play: <span className="text-white">{show.playlistName}</span>
                             </div>
                          )}
                       </div>
                     ))
                   )}
                </div>
             </div>
           ) : (
             /* Create Show Form */
             <div className="bg-tw-card border border-tw-border rounded-xl p-6 flex-1 animate-fade-in">
                <div className="flex justify-between items-center mb-6 border-b border-tw-border pb-4">
                   <h3 className="text-lg font-bold text-white">Schedule New Show</h3>
                   <button onClick={() => setShowForm(false)} className="text-xs font-mono font-bold text-tw-text hover:text-white">CANCEL</button>
                </div>

                <div className="space-y-5">
                   <div>
                      <label className="block text-xs font-bold text-tw-text mb-1 uppercase">Show Title</label>
                      <input 
                        type="text" 
                        value={formData.title}
                        onChange={e => setFormData({...formData, title: e.target.value})}
                        placeholder="Show title"
                        className="w-full bg-black border border-tw-border rounded p-3 text-white focus:border-freq-neon focus:outline-none"
                        autoFocus
                      />
                   </div>

                   <div className="grid grid-cols-2 gap-4">
                      <div>
                         <label className="block text-xs font-bold text-tw-text mb-1 uppercase">Start Time</label>
                         <input 
                           type="time" 
                           value={formData.time}
                           onChange={e => setFormData({...formData, time: e.target.value})}
                           className="w-full bg-black border border-tw-border rounded p-3 text-white focus:border-freq-neon focus:outline-none"
                         />
                      </div>
                      <div>
                         <label className="block text-xs font-bold text-tw-text mb-1 uppercase">Duration (mins)</label>
                         <select 
                           value={formData.duration}
                           onChange={e => setFormData({...formData, duration: e.target.value})}
                           className="w-full bg-black border border-tw-border rounded p-3 text-white focus:border-freq-neon focus:outline-none"
                         >
                           <option value="30">30 mins</option>
                           <option value="60">1 hour</option>
                           <option value="90">1.5 hours</option>
                           <option value="120">2 hours</option>
                         </select>
                      </div>
                   </div>

                   {/* Recurrence Toggle */}
                   <div className="bg-black/40 p-3 rounded-lg border border-tw-border flex items-center justify-between">
                      <div className="flex items-center gap-3">
                         <div className="p-2 bg-tw-hover rounded text-freq-electric"><Repeat className="w-4 h-4" /></div>
                         <div>
                            <div className="text-sm font-bold text-white">Repeat Show</div>
                            <div className="text-xs text-tw-text">Schedule this regularly</div>
                         </div>
                      </div>
                      <label className="relative inline-flex items-center cursor-pointer">
                         <input type="checkbox" className="sr-only peer" checked={formData.isRecurring} onChange={e => setFormData({...formData, isRecurring: e.target.checked})} />
                         <div className="w-9 h-5 bg-tw-hover peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-tw-border after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-freq-electric"></div>
                      </label>
                   </div>
                   
                   {formData.isRecurring && (
                      <div className="pl-4 border-l-2 border-freq-electric animate-fade-in">
                         <label className="block text-xs font-bold text-tw-text mb-1 uppercase">Recurrence Pattern</label>
                         <select 
                           value={formData.recurrenceType}
                           onChange={e => setFormData({...formData, recurrenceType: e.target.value})}
                           className="w-full bg-black border border-tw-border rounded p-2 text-white text-sm focus:border-freq-electric focus:outline-none"
                         >
                           <option value="WEEKLY">Weekly on {selectedDate.toLocaleDateString('default', { weekday: 'long' })}</option>
                           <option value="DAILY">Daily</option>
                         </select>
                      </div>
                   )}

                   {/* Auto-Play Toggle */}
                   <div className="bg-black/40 p-3 rounded-lg border border-tw-border flex items-center justify-between">
                      <div className="flex items-center gap-3">
                         <div className="p-2 bg-tw-hover rounded text-freq-neon"><Music className="w-4 h-4" /></div>
                         <div>
                            <div className="text-sm font-bold text-white">Auto-Play Playlist</div>
                            <div className="text-xs text-tw-text">Go on air automatically</div>
                         </div>
                      </div>
                      <label className="relative inline-flex items-center cursor-pointer">
                         <input type="checkbox" className="sr-only peer" checked={formData.autoPlay} onChange={e => setFormData({...formData, autoPlay: e.target.checked})} />
                         <div className="w-9 h-5 bg-tw-hover peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-tw-border after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-tw-purple"></div>
                      </label>
                   </div>

                   {formData.autoPlay && (
                      <div className="pl-4 border-l-2 border-freq-neon animate-fade-in">
                         <label className="block text-xs font-bold text-tw-text mb-1 uppercase">Select Playlist</label>
                         <select 
                           value={formData.playlistName}
                           onChange={e => setFormData({...formData, playlistName: e.target.value})}
                           className="w-full bg-black border border-tw-border rounded p-2 text-white text-sm focus:border-freq-neon focus:outline-none"
                         >
                           <option value="">-- Choose Playlist --</option>
                           <option value="Chill Vibes Vol. 2">Chill Vibes Vol. 2</option>
                           <option value="High Energy Mix">High Energy Mix</option>
                           <option value="Talk Show Intro">Talk Show Intro</option>
                         </select>
                      </div>
                   )}

                   {/* Push Notification Toggle */}
                    <div className="bg-black/40 p-3 rounded-lg border border-tw-border flex items-center justify-between">
                      <div className="flex items-center gap-3">
                         <div className="p-2 bg-tw-hover rounded text-freq-neon"><Smartphone className="w-4 h-4" /></div>
                         <div>
                            <div className="text-sm font-bold text-white">Notify Followers</div>
                            <div className="text-xs text-tw-text">Send an alert when the station goes on air</div>
                         </div>
                      </div>
                      <label className="relative inline-flex items-center cursor-pointer">
                         <input type="checkbox" className="sr-only peer" checked={formData.notifyFollowers} onChange={e => setFormData({...formData, notifyFollowers: e.target.checked})} />
                         <div className="w-9 h-5 bg-tw-hover peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-tw-border after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-freq-neon"></div>
                      </label>
                   </div>

                   <button 
                     onClick={handleSave}
                     className="w-full py-3 bg-white text-black font-black text-lg tracking-wider rounded hover:bg-freq-neon hover:scale-[1.01] transition-all mt-4"
                   >
                     SAVE TO SCHEDULE
                   </button>
                </div>
             </div>
           )}

        </div>
      </div>
    </div>
  );
};

export default ShowScheduler;