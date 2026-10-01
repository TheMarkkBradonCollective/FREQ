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

const MOCK_SCHEDULE: ScheduledShow[] = [
  { id: '1', title: 'Morning Coffee', date: '2023-10-25', time: '08:00', duration: '1h', isRecurring: true, recurrenceType: 'DAILY', autoPlay: false },
  { id: '2', title: 'Late Night Lo-Fi', date: '2023-10-25', time: '22:00', duration: '2h', isRecurring: true, recurrenceType: 'WEEKLY', autoPlay: true, playlistName: 'Chill Vibes Vol. 2' },
];

const ShowScheduler: React.FC<ShowSchedulerProps> = ({ onBack }) => {
  const [selectedDate, setSelectedDate] = useState<Date>(new Date());
  const [schedule, setSchedule] = useState<ScheduledShow[]>(MOCK_SCHEDULE);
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
          className="p-2 rounded-full hover:bg-zinc-800 transition-colors text-gray-400 hover:text-white"
        >
          <ArrowLeft className="w-6 h-6" />
        </button>
        <div>
           <h1 className="text-3xl font-black text-white tracking-tighter">SHOW SCHEDULER</h1>
           <p className="text-gray-400 font-mono text-sm">Plan your frequency. Automate your sound.</p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        
        {/* LEFT: Calendar View (7 cols) */}
        <div className="lg:col-span-7 bg-zinc-900/50 border border-zinc-800 rounded-xl p-6 h-fit">
           <div className="flex items-center justify-between mb-6">
              <h2 className="text-xl font-bold text-white flex items-center gap-2">
                 <CalendarIcon className="w-5 h-5 text-freq-neon" />
                 {monthName} <span className="text-gray-500">{year}</span>
              </h2>
              <div className="flex gap-2">
                <button onClick={handlePrevMonth} className="p-2 hover:bg-zinc-800 rounded text-gray-400 hover:text-white"><ChevronLeft className="w-5 h-5" /></button>
                <button onClick={handleNextMonth} className="p-2 hover:bg-zinc-800 rounded text-gray-400 hover:text-white"><ChevronRight className="w-5 h-5" /></button>
              </div>
           </div>

           {/* Calendar Grid */}
           <div className="grid grid-cols-7 gap-2 mb-2 text-center">
              {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(day => (
                <div key={day} className="text-xs font-mono font-bold text-gray-500 uppercase py-2">{day}</div>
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
                        ? 'bg-freq-neon text-black border-freq-neon shadow-[0_0_15px_rgba(0,255,65,0.3)]' 
                        : 'bg-zinc-900 border-zinc-800 hover:border-zinc-600 text-gray-300'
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
             <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-6 flex-1 min-h-[400px] flex flex-col">
                <div className="flex justify-between items-center mb-6">
                   <div>
                     <h3 className="text-lg font-bold text-white">
                        {selectedDate.toLocaleDateString('default', { weekday: 'long', month: 'long', day: 'numeric' })}
                     </h3>
                     <p className="text-xs text-gray-500 font-mono mt-1">{selectedDayShows.length} Scheduled Shows</p>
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
                     <div className="h-full flex flex-col items-center justify-center text-gray-500 border-2 border-dashed border-zinc-800 rounded-lg bg-black/20">
                        <CalendarIcon className="w-8 h-8 mb-2 opacity-50" />
                        <p className="text-sm">No shows scheduled.</p>
                     </div>
                   ) : (
                     selectedDayShows.map(show => (
                       <div key={show.id} className="p-4 bg-black border border-zinc-800 rounded-lg group hover:border-zinc-600 transition-colors">
                          <div className="flex justify-between items-start mb-2">
                             <h4 className="font-bold text-white">{show.title}</h4>
                             <button className="text-gray-600 hover:text-red-500 transition-colors"><Trash2 className="w-4 h-4" /></button>
                          </div>
                          <div className="flex items-center gap-4 text-xs font-mono text-gray-400">
                             <span className="flex items-center gap-1"><Clock className="w-3 h-3" /> {show.time} ({show.duration})</span>
                             {show.isRecurring && (
                               <span className="flex items-center gap-1 text-freq-electric"><Repeat className="w-3 h-3" /> {show.recurrenceType}</span>
                             )}
                          </div>
                          {show.autoPlay && (
                             <div className="mt-3 text-xs bg-zinc-900 p-2 rounded border border-zinc-800 flex items-center gap-2 text-gray-300">
                                <Music className="w-3 h-3 text-purple-400" />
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
             <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-6 flex-1 animate-fade-in">
                <div className="flex justify-between items-center mb-6 border-b border-zinc-800 pb-4">
                   <h3 className="text-lg font-bold text-white">Schedule New Show</h3>
                   <button onClick={() => setShowForm(false)} className="text-xs font-mono font-bold text-gray-500 hover:text-white">CANCEL</button>
                </div>

                <div className="space-y-5">
                   <div>
                      <label className="block text-xs font-bold text-gray-500 mb-1 uppercase">Show Title</label>
                      <input 
                        type="text" 
                        value={formData.title}
                        onChange={e => setFormData({...formData, title: e.target.value})}
                        placeholder="e.g. Friday Night Funk"
                        className="w-full bg-black border border-zinc-700 rounded p-3 text-white focus:border-freq-neon focus:outline-none"
                        autoFocus
                      />
                   </div>

                   <div className="grid grid-cols-2 gap-4">
                      <div>
                         <label className="block text-xs font-bold text-gray-500 mb-1 uppercase">Start Time</label>
                         <input 
                           type="time" 
                           value={formData.time}
                           onChange={e => setFormData({...formData, time: e.target.value})}
                           className="w-full bg-black border border-zinc-700 rounded p-3 text-white focus:border-freq-neon focus:outline-none"
                         />
                      </div>
                      <div>
                         <label className="block text-xs font-bold text-gray-500 mb-1 uppercase">Duration (mins)</label>
                         <select 
                           value={formData.duration}
                           onChange={e => setFormData({...formData, duration: e.target.value})}
                           className="w-full bg-black border border-zinc-700 rounded p-3 text-white focus:border-freq-neon focus:outline-none"
                         >
                           <option value="30">30 mins</option>
                           <option value="60">1 hour</option>
                           <option value="90">1.5 hours</option>
                           <option value="120">2 hours</option>
                         </select>
                      </div>
                   </div>

                   {/* Recurrence Toggle */}
                   <div className="bg-black/40 p-3 rounded-lg border border-zinc-800 flex items-center justify-between">
                      <div className="flex items-center gap-3">
                         <div className="p-2 bg-zinc-800 rounded text-freq-electric"><Repeat className="w-4 h-4" /></div>
                         <div>
                            <div className="text-sm font-bold text-white">Repeat Show</div>
                            <div className="text-xs text-gray-500">Schedule this regularly</div>
                         </div>
                      </div>
                      <label className="relative inline-flex items-center cursor-pointer">
                         <input type="checkbox" className="sr-only peer" checked={formData.isRecurring} onChange={e => setFormData({...formData, isRecurring: e.target.checked})} />
                         <div className="w-9 h-5 bg-zinc-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-freq-electric"></div>
                      </label>
                   </div>
                   
                   {formData.isRecurring && (
                      <div className="pl-4 border-l-2 border-freq-electric animate-fade-in">
                         <label className="block text-xs font-bold text-gray-500 mb-1 uppercase">Recurrence Pattern</label>
                         <select 
                           value={formData.recurrenceType}
                           onChange={e => setFormData({...formData, recurrenceType: e.target.value})}
                           className="w-full bg-black border border-zinc-700 rounded p-2 text-white text-sm focus:border-freq-electric focus:outline-none"
                         >
                           <option value="WEEKLY">Weekly on {selectedDate.toLocaleDateString('default', { weekday: 'long' })}</option>
                           <option value="DAILY">Daily</option>
                         </select>
                      </div>
                   )}

                   {/* Auto-Play Toggle */}
                   <div className="bg-black/40 p-3 rounded-lg border border-zinc-800 flex items-center justify-between">
                      <div className="flex items-center gap-3">
                         <div className="p-2 bg-zinc-800 rounded text-purple-400"><Music className="w-4 h-4" /></div>
                         <div>
                            <div className="text-sm font-bold text-white">Auto-Play Playlist</div>
                            <div className="text-xs text-gray-500">Go on air automatically</div>
                         </div>
                      </div>
                      <label className="relative inline-flex items-center cursor-pointer">
                         <input type="checkbox" className="sr-only peer" checked={formData.autoPlay} onChange={e => setFormData({...formData, autoPlay: e.target.checked})} />
                         <div className="w-9 h-5 bg-zinc-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-purple-500"></div>
                      </label>
                   </div>

                   {formData.autoPlay && (
                      <div className="pl-4 border-l-2 border-purple-500 animate-fade-in">
                         <label className="block text-xs font-bold text-gray-500 mb-1 uppercase">Select Playlist</label>
                         <select 
                           value={formData.playlistName}
                           onChange={e => setFormData({...formData, playlistName: e.target.value})}
                           className="w-full bg-black border border-zinc-700 rounded p-2 text-white text-sm focus:border-purple-500 focus:outline-none"
                         >
                           <option value="">-- Choose Playlist --</option>
                           <option value="Chill Vibes Vol. 2">Chill Vibes Vol. 2</option>
                           <option value="High Energy Mix">High Energy Mix</option>
                           <option value="Talk Show Intro">Talk Show Intro</option>
                         </select>
                      </div>
                   )}

                   {/* Push Notification Toggle */}
                    <div className="bg-black/40 p-3 rounded-lg border border-zinc-800 flex items-center justify-between">
                      <div className="flex items-center gap-3">
                         <div className="p-2 bg-zinc-800 rounded text-freq-neon"><Smartphone className="w-4 h-4" /></div>
                         <div>
                            <div className="text-sm font-bold text-white">Notify Followers</div>
                            <div className="text-xs text-gray-500">Send an alert when the station goes on air</div>
                         </div>
                      </div>
                      <label className="relative inline-flex items-center cursor-pointer">
                         <input type="checkbox" className="sr-only peer" checked={formData.notifyFollowers} onChange={e => setFormData({...formData, notifyFollowers: e.target.checked})} />
                         <div className="w-9 h-5 bg-zinc-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-freq-neon"></div>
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