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
             <stop offset="0%" stopColor="#8fae7b" stopOpacity="0.2" />
             <stop offset="100%" stopColor="#8fae7b" stopOpacity="0" />
           </linearGradient>
         </defs>
         
         {/* Line Path */}
         <path 
           d="M0,50 L100,50" 
           fill="none" 
           stroke="#8fae7b" 
           strokeWidth="1.5"
         />
       </svg>
       {/* Labels */}
       <div className="flex justify-between text-[10px] text-tw-text font-mono mt-2">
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
       {[0, 0, 0, 0, 0, 0, 0, 0].map((h, i) => (
         <div key={i} className="flex-1 flex flex-col items-center gap-2 group">
            <div className="w-full bg-tw-hover rounded-t relative h-full flex items-end overflow-hidden group-hover:bg-tw-hover transition-colors">
               <div 
                 className="w-full bg-freq-electric transition-all duration-1000" 
                 style={{ height: `${h}%` }} 
               ></div>
            </div>
            <span className="text-[10px] text-tw-text font-mono">{(16 + i) % 24}:00</span>
         </div>
       ))}
    </div>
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
                 ANALYTICS <span className="text-xs font-mono bg-tw-hover text-tw-text px-2 py-0.5 rounded border border-tw-border">DATA</span>
               </h1>
               <p className="text-xs font-mono text-tw-text mt-1">Deep dive into your station's performance.</p>
            </div>
         </div>
         
         <div className="flex items-center gap-3">
             <div className="bg-tw-card border border-tw-border rounded-lg p-1 flex">
                {(['7D', '30D', '90D'] as const).map((r) => (
                   <button 
                     key={r}
                     onClick={() => setTimeRange(r)}
                     className={`px-3 py-1 text-xs font-bold rounded ${timeRange === r ? 'bg-freq-neon text-black shadow-lg' : 'text-tw-text hover:text-white'}`}
                   >
                      {r}
                   </button>
                ))}
             </div>
             <button className="p-2 bg-tw-card border border-tw-border rounded-lg text-tw-text hover:text-white">
                <Download className="w-5 h-5" />
             </button>
         </div>
      </div>

      <div className="flex-1 overflow-y-auto p-6 custom-scrollbar">
         <div className="max-w-6xl mx-auto space-y-8">
            
            {/* Top Level Stats */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
               <div className="bg-tw-card border border-tw-border p-6 rounded-xl">
                  <div className="flex items-center justify-between mb-4">
                     <span className="text-xs font-bold text-tw-text uppercase">Total Listeners</span>
                     <Users className="w-4 h-4 text-freq-neon" />
                  </div>
                  <div className="text-3xl font-black text-white">0</div>
                  <div className="flex items-center gap-1 text-xs text-tw-text mt-2 font-mono">
                     No listeners yet
                  </div>
               </div>
               
               <div className="bg-tw-card border border-tw-border p-6 rounded-xl">
                  <div className="flex items-center justify-between mb-4">
                     <span className="text-xs font-bold text-tw-text uppercase">Avg. Listen Time</span>
                     <Clock className="w-4 h-4 text-freq-electric" />
                  </div>
                  <div className="text-3xl font-black text-white">0m</div>
                  <div className="flex items-center gap-1 text-xs text-tw-text mt-2 font-mono">
                     No airtime yet
                  </div>
               </div>

               <div className="bg-tw-card border border-tw-border p-6 rounded-xl">
                  <div className="flex items-center justify-between mb-4">
                     <span className="text-xs font-bold text-tw-text uppercase">Chat Messages</span>
                     <MessageSquare className="w-4 h-4 text-freq-neon" />
                  </div>
                  <div className="text-3xl font-black text-white">0</div>
                  <div className="flex items-center gap-1 text-xs text-tw-text mt-2 font-mono">
                     No messages yet
                  </div>
               </div>

               <div className="bg-tw-card border border-tw-border p-6 rounded-xl">
                  <div className="flex items-center justify-between mb-4">
                     <span className="text-xs font-bold text-tw-text uppercase">Net Revenue</span>
                     <DollarSign className="w-4 h-4 text-freq-neon" />
                  </div>
                  <div className="text-3xl font-black text-white">$0</div>
                  <div className="flex items-center gap-1 text-xs text-tw-text mt-2 font-mono">
                     No revenue yet
                  </div>
               </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
               
               {/* Listener Retention */}
               <div className="bg-tw-card border border-tw-border rounded-xl p-6">
                  <div className="flex items-center justify-between mb-6">
                     <div>
                        <h3 className="text-lg font-bold text-white">Listener Retention</h3>
                        <p className="text-xs text-tw-text">Average drop-off rate during broadcasts.</p>
                     </div>
                     <Activity className="w-5 h-5 text-freq-neon" />
                  </div>
                  <RetentionChart />
                  <div className="mt-4 p-4 bg-black rounded-lg border border-tw-border">
                     <h4 className="text-xs font-bold text-white mb-1 flex items-center gap-2">
                        <TrendingUp className="w-3 h-3 text-freq-neon" /> Insight
                     </h4>
                     <p className="text-xs text-tw-text">
                        Retention shows here after a show has listeners.
                     </p>
                  </div>
               </div>

               {/* Peak Times */}
               <div className="bg-tw-card border border-tw-border rounded-xl p-6">
                  <div className="flex items-center justify-between mb-6">
                     <div>
                        <h3 className="text-lg font-bold text-white">Peak Times (UTC)</h3>
                        <p className="text-xs text-tw-text">When your audience is most active.</p>
                     </div>
                     <Clock className="w-5 h-5 text-freq-electric" />
                  </div>
                  <PeakTimesChart />
                  <div className="mt-4 grid grid-cols-2 gap-4">
                     <div className="p-3 bg-black rounded border border-tw-border">
                        <span className="text-[10px] text-tw-text font-mono uppercase block mb-1">Best Day</span>
                        <span className="text-sm font-bold text-white">—</span>
                     </div>
                     <div className="p-3 bg-black rounded border border-tw-border">
                        <span className="text-[10px] text-tw-text font-mono uppercase block mb-1">Best Time</span>
                        <span className="text-sm font-bold text-white">—</span>
                     </div>
                  </div>
               </div>
            </div>

            {/* Engagement & Revenue */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
               
               {/* Chat Engagement */}
               <div className="lg:col-span-2 bg-tw-card border border-tw-border rounded-xl p-6">
                  <h3 className="text-lg font-bold text-white mb-6 flex items-center gap-2">
                     <MessageSquare className="w-5 h-5 text-freq-neon" /> Chat Engagement
                  </h3>
                  
                  <p className="text-sm text-tw-text">No chat yet.</p>
               </div>

               {/* Revenue Breakdown */}
               <div className="bg-tw-card border border-tw-border rounded-xl p-6">
                   <h3 className="text-lg font-bold text-white mb-6 flex items-center gap-2">
                     <PieChart className="w-5 h-5 text-freq-neon" /> Revenue Split
                  </h3>

                  <div className="flex items-center justify-center py-6 relative">
                     <div className="w-40 h-40 rounded-full border-8 border-tw-border relative flex items-center justify-center">
                        <div className="absolute inset-0 rounded-full border-8 border-freq-neon border-t-transparent border-l-transparent rotate-45"></div>
                        <div className="absolute inset-0 rounded-full border-8 border-freq-electric border-b-transparent border-r-transparent border-l-transparent -rotate-12"></div>
                        <div className="text-center">
                           <div className="text-2xl font-black text-white">$0</div>
                           <div className="text-[10px] text-tw-text uppercase">Total</div>
                        </div>
                     </div>
                  </div>

                  <div className="space-y-3 mt-4">
                     <div className="flex justify-between items-center text-sm">
                        <div className="flex items-center gap-2">
                           <div className="w-3 h-3 rounded-full bg-freq-neon"></div>
                           <span className="text-tw-text">Subscriptions</span>
                        </div>
                        <span className="font-bold text-white">0%</span>
                     </div>
                     <div className="flex justify-between items-center text-sm">
                        <div className="flex items-center gap-2">
                           <div className="w-3 h-3 rounded-full bg-freq-electric"></div>
                           <span className="text-tw-text">Tips & Donations</span>
                        </div>
                        <span className="font-bold text-white">0%</span>
                     </div>
                     <div className="flex justify-between items-center text-sm">
                        <div className="flex items-center gap-2">
                           <div className="w-3 h-3 rounded-full bg-tw-purple"></div>
                           <span className="text-tw-text">Sponsorships</span>
                        </div>
                        <span className="font-bold text-white">0%</span>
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