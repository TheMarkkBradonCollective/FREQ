import React, { useState } from 'react';
import { 
  ArrowLeft, Users, Clock, MessageSquare, TrendingUp, 
  BarChart2, Calendar, Download, Activity, DollarSign,
  PieChart, ArrowUpRight, ArrowDownRight, MapPin
} from 'lucide-react';

interface AnalyticsDashboardProps {
  onBack: () => void;
}

const AnalyticsDashboard: React.FC<AnalyticsDashboardProps> = ({ onBack }) => {
  const [timeRange, setTimeRange] = useState<'7D' | '30D' | '90D'>('7D');

  // Simple SVG Line Chart Component for Retention
  const RetentionChart = () => (
    <div className="w-full h-48 relative pt-4">
       <svg viewBox="0 0 100 50" className="w-full h-full overflow-visible" preserveAspectRatio="none">
         {/* Grid lines */}
         <line x1="0" y1="0" x2="100" y2="0" stroke="#333" strokeWidth="0.5" strokeDasharray="2" />
         <line x1="0" y1="25" x2="100" y2="25" stroke="#333" strokeWidth="0.5" strokeDasharray="2" />
         <line x1="0" y1="50" x2="100" y2="50" stroke="#333" strokeWidth="0.5" strokeDasharray="2" />
         
         {/* Area Gradient */}
         <defs>
           <linearGradient id="retentionGradient" x1="0" x2="0" y1="0" y2="1">
             <stop offset="0%" stopColor="#00ff41" stopOpacity="0.2" />
             <stop offset="100%" stopColor="#00ff41" stopOpacity="0" />
           </linearGradient>
         </defs>
         
         {/* Line Path */}
         <path 
           d="M0,10 Q20,15 40,25 T80,35 T100,45" 
           fill="none" 
           stroke="#00ff41" 
           strokeWidth="1.5"
         />
         {/* Area Path */}
         <path 
           d="M0,10 Q20,15 40,25 T80,35 T100,45 V50 H0 Z" 
           fill="url(#retentionGradient)" 
         />
       </svg>
       {/* Labels */}
       <div className="flex justify-between text-[10px] text-gray-500 font-mono mt-2">
         <span>0m</span>
         <span>15m</span>
         <span>30m</span>
         <span>45m</span>
         <span>60m+</span>
       </div>
    </div>
  );

  // Simple Bar Chart for Peak Times
  const PeakTimesChart = () => (
    <div className="flex items-end justify-between h-40 gap-2 pt-4">
       {[35, 55, 40, 75, 90, 60, 45, 30].map((h, i) => (
         <div key={i} className="flex-1 flex flex-col items-center gap-2 group">
            <div className="w-full bg-zinc-800 rounded-t relative h-full flex items-end overflow-hidden group-hover:bg-zinc-700 transition-colors">
               <div 
                 className="w-full bg-freq-electric transition-all duration-1000" 
                 style={{ height: `${h}%` }} 
               ></div>
            </div>
            <span className="text-[10px] text-gray-500 font-mono">{(16 + i) % 24}:00</span>
         </div>
       ))}
    </div>
  );

  return (
    <div className="flex flex-col h-[calc(100vh-64px)] bg-black animate-fade-in font-sans text-white">
      
      {/* Header */}
      <div className="flex items-center justify-between p-6 border-b border-zinc-900 bg-zinc-950">
         <div className="flex items-center gap-4">
            <button 
              onClick={onBack}
              className="p-2 rounded-full hover:bg-zinc-800 transition-colors text-gray-400 hover:text-white"
            >
              <ArrowLeft className="w-6 h-6" />
            </button>
            <div>
               <h1 className="text-2xl font-black tracking-tighter text-white flex items-center gap-2">
                 ANALYTICS <span className="text-xs font-mono bg-zinc-800 text-gray-400 px-2 py-0.5 rounded border border-zinc-700">DATA</span>
               </h1>
               <p className="text-xs font-mono text-gray-500 mt-1">Deep dive into your station's performance.</p>
            </div>
         </div>
         
         <div className="flex items-center gap-3">
             <div className="bg-zinc-900 border border-zinc-800 rounded-lg p-1 flex">
                {(['7D', '30D', '90D'] as const).map((r) => (
                   <button 
                     key={r}
                     onClick={() => setTimeRange(r)}
                     className={`px-3 py-1 text-xs font-bold rounded ${timeRange === r ? 'bg-freq-neon text-black shadow-lg' : 'text-gray-500 hover:text-white'}`}
                   >
                      {r}
                   </button>
                ))}
             </div>
             <button className="p-2 bg-zinc-900 border border-zinc-800 rounded-lg text-gray-400 hover:text-white">
                <Download className="w-5 h-5" />
             </button>
         </div>
      </div>

      <div className="flex-1 overflow-y-auto p-6 custom-scrollbar">
         <div className="max-w-6xl mx-auto space-y-8">
            
            {/* Top Level Stats */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
               <div className="bg-zinc-900 border border-zinc-800 p-6 rounded-xl">
                  <div className="flex items-center justify-between mb-4">
                     <span className="text-xs font-bold text-gray-500 uppercase">Total Listeners</span>
                     <Users className="w-4 h-4 text-freq-neon" />
                  </div>
                  <div className="text-3xl font-black text-white">12.4k</div>
                  <div className="flex items-center gap-1 text-xs text-freq-neon mt-2 font-mono">
                     <ArrowUpRight className="w-3 h-3" /> +12% vs last {timeRange.toLowerCase()}
                  </div>
               </div>
               
               <div className="bg-zinc-900 border border-zinc-800 p-6 rounded-xl">
                  <div className="flex items-center justify-between mb-4">
                     <span className="text-xs font-bold text-gray-500 uppercase">Avg. Listen Time</span>
                     <Clock className="w-4 h-4 text-freq-electric" />
                  </div>
                  <div className="text-3xl font-black text-white">42m</div>
                  <div className="flex items-center gap-1 text-xs text-freq-neon mt-2 font-mono">
                     <ArrowUpRight className="w-3 h-3" /> +5m vs last {timeRange.toLowerCase()}
                  </div>
               </div>

               <div className="bg-zinc-900 border border-zinc-800 p-6 rounded-xl">
                  <div className="flex items-center justify-between mb-4">
                     <span className="text-xs font-bold text-gray-500 uppercase">Chat Messages</span>
                     <MessageSquare className="w-4 h-4 text-purple-400" />
                  </div>
                  <div className="text-3xl font-black text-white">8,540</div>
                  <div className="flex items-center gap-1 text-xs text-red-500 mt-2 font-mono">
                     <ArrowDownRight className="w-3 h-3" /> -2% vs last {timeRange.toLowerCase()}
                  </div>
               </div>

               <div className="bg-zinc-900 border border-zinc-800 p-6 rounded-xl">
                  <div className="flex items-center justify-between mb-4">
                     <span className="text-xs font-bold text-gray-500 uppercase">Net Revenue</span>
                     <DollarSign className="w-4 h-4 text-green-400" />
                  </div>
                  <div className="text-3xl font-black text-white">$1,240</div>
                  <div className="flex items-center gap-1 text-xs text-freq-neon mt-2 font-mono">
                     <ArrowUpRight className="w-3 h-3" /> +24% vs last {timeRange.toLowerCase()}
                  </div>
               </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
               
               {/* Listener Retention */}
               <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-6">
                  <div className="flex items-center justify-between mb-6">
                     <div>
                        <h3 className="text-lg font-bold text-white">Listener Retention</h3>
                        <p className="text-xs text-gray-500">Average drop-off rate during broadcasts.</p>
                     </div>
                     <Activity className="w-5 h-5 text-freq-neon" />
                  </div>
                  <RetentionChart />
                  <div className="mt-4 p-4 bg-black rounded-lg border border-zinc-800">
                     <h4 className="text-xs font-bold text-white mb-1 flex items-center gap-2">
                        <TrendingUp className="w-3 h-3 text-freq-neon" /> Insight
                     </h4>
                     <p className="text-xs text-gray-400">
                        Listeners tend to drop off after <strong>45 minutes</strong>. Consider scheduling a guest or a genre switch at the 40-minute mark to retain engagement.
                     </p>
                  </div>
               </div>

               {/* Peak Times */}
               <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-6">
                  <div className="flex items-center justify-between mb-6">
                     <div>
                        <h3 className="text-lg font-bold text-white">Peak Times (UTC)</h3>
                        <p className="text-xs text-gray-500">When your audience is most active.</p>
                     </div>
                     <Clock className="w-5 h-5 text-freq-electric" />
                  </div>
                  <PeakTimesChart />
                  <div className="mt-4 grid grid-cols-2 gap-4">
                     <div className="p-3 bg-black rounded border border-zinc-800">
                        <span className="text-[10px] text-gray-500 font-mono uppercase block mb-1">Best Day</span>
                        <span className="text-sm font-bold text-white">Friday</span>
                     </div>
                     <div className="p-3 bg-black rounded border border-zinc-800">
                        <span className="text-[10px] text-gray-500 font-mono uppercase block mb-1">Best Time</span>
                        <span className="text-sm font-bold text-white">20:00 - 22:00</span>
                     </div>
                  </div>
               </div>
            </div>

            {/* Engagement & Revenue */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
               
               {/* Chat Engagement */}
               <div className="lg:col-span-2 bg-zinc-900 border border-zinc-800 rounded-xl p-6">
                  <h3 className="text-lg font-bold text-white mb-6 flex items-center gap-2">
                     <MessageSquare className="w-5 h-5 text-purple-400" /> Chat Engagement
                  </h3>
                  
                  <div className="space-y-4">
                     {[
                        { user: 'RetroFan99', msgs: 420, sentiment: 'Positive', role: 'Subscriber' },
                        { user: 'BassHead_UK', msgs: 315, sentiment: 'Neutral', role: 'Follower' },
                        { user: 'SynthLover', msgs: 280, sentiment: 'Positive', role: 'Subscriber' },
                        { user: 'NightOwl', msgs: 150, sentiment: 'Positive', role: 'Follower' },
                     ].map((u, i) => (
                        <div key={i} className="flex items-center justify-between p-3 bg-black/40 border border-zinc-800 rounded-lg hover:border-zinc-700 transition-colors">
                           <div className="flex items-center gap-3">
                              <div className="w-8 h-8 rounded-full bg-zinc-800 flex items-center justify-center font-bold text-xs text-gray-400">
                                 {u.user[0]}
                              </div>
                              <div>
                                 <div className="font-bold text-sm text-white">{u.user}</div>
                                 <div className="text-[10px] text-gray-500 font-mono">{u.role}</div>
                              </div>
                           </div>
                           <div className="text-right">
                              <div className="font-mono font-bold text-white">{u.msgs} msgs</div>
                              <div className="text-[10px] text-freq-neon">{u.sentiment}</div>
                           </div>
                        </div>
                     ))}
                  </div>
               </div>

               {/* Revenue Breakdown */}
               <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-6">
                   <h3 className="text-lg font-bold text-white mb-6 flex items-center gap-2">
                     <PieChart className="w-5 h-5 text-green-400" /> Revenue Split
                  </h3>

                  <div className="flex items-center justify-center py-6 relative">
                     <div className="w-40 h-40 rounded-full border-8 border-zinc-800 relative flex items-center justify-center">
                        <div className="absolute inset-0 rounded-full border-8 border-freq-neon border-t-transparent border-l-transparent rotate-45"></div>
                        <div className="absolute inset-0 rounded-full border-8 border-freq-electric border-b-transparent border-r-transparent border-l-transparent -rotate-12"></div>
                        <div className="text-center">
                           <div className="text-2xl font-black text-white">$1.2k</div>
                           <div className="text-[10px] text-gray-500 uppercase">Total</div>
                        </div>
                     </div>
                  </div>

                  <div className="space-y-3 mt-4">
                     <div className="flex justify-between items-center text-sm">
                        <div className="flex items-center gap-2">
                           <div className="w-3 h-3 rounded-full bg-freq-neon"></div>
                           <span className="text-gray-400">Subscriptions</span>
                        </div>
                        <span className="font-bold text-white">65%</span>
                     </div>
                     <div className="flex justify-between items-center text-sm">
                        <div className="flex items-center gap-2">
                           <div className="w-3 h-3 rounded-full bg-freq-electric"></div>
                           <span className="text-gray-400">Tips & Donations</span>
                        </div>
                        <span className="font-bold text-white">25%</span>
                     </div>
                     <div className="flex justify-between items-center text-sm">
                        <div className="flex items-center gap-2">
                           <div className="w-3 h-3 rounded-full bg-purple-500"></div>
                           <span className="text-gray-400">Sponsorships</span>
                        </div>
                        <span className="font-bold text-white">10%</span>
                     </div>
                  </div>
               </div>

            </div>

         </div>
      </div>
    </div>
  );
};

export default AnalyticsDashboard;