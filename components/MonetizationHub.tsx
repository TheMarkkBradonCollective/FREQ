import React, { useState } from 'react';
import { 
  ArrowLeft, DollarSign, CreditCard, Star, Gift, Briefcase, 
  TrendingUp, Users, Settings, Check, ShieldCheck, PieChart,
  Crown, Ticket, AlertCircle
} from 'lucide-react';

interface MonetizationHubProps {
  onBack: () => void;
}

const MonetizationHub: React.FC<MonetizationHubProps> = ({ onBack }) => {
  const [activeTab, setActiveTab] = useState<'OVERVIEW' | 'SUBS' | 'TIPS' | 'SPONSORS'>('OVERVIEW');
  const [enableTips, setEnableTips] = useState(true);
  const [subPrice, setSubPrice] = useState('4.99');
  
  const transactions = [
    { id: 1, user: 'RetroFan99', type: 'TIP', amount: 5.00, date: '2 mins ago' },
    { id: 2, user: 'SynthLover', type: 'SUB', amount: 4.99, date: '1 hour ago' },
    { id: 3, user: 'NeonDreams', type: 'TICKET', amount: 10.00, date: '3 hours ago' },
    { id: 4, user: 'BassHead_UK', type: 'TIP', amount: 2.00, date: '5 hours ago' },
  ];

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
                 MONETIZATION HUB <span className="text-xs font-mono bg-freq-neon text-black px-2 py-0.5 rounded">BETA</span>
               </h1>
               <p className="text-xs font-mono text-gray-500 mt-1">Manage your revenue streams and payout settings.</p>
            </div>
         </div>
         
         <div className="flex items-center gap-4">
            <div className="text-right hidden md:block">
               <div className="text-[10px] font-bold text-gray-500 uppercase tracking-widest">Available Payout</div>
               <div className="text-2xl font-black text-freq-electric">$342.50</div>
            </div>
            <button className="bg-white text-black px-4 py-2 rounded font-bold hover:bg-freq-electric transition-colors flex items-center gap-2">
               <CreditCard className="w-4 h-4" /> CASHOUT
            </button>
         </div>
      </div>

      <div className="flex flex-1 overflow-hidden">
        
        {/* Sidebar Nav */}
        <div className="w-64 border-r border-zinc-900 bg-zinc-950 hidden md:flex flex-col p-4 gap-2">
           <button 
             onClick={() => setActiveTab('OVERVIEW')}
             className={`flex items-center gap-3 px-4 py-3 rounded-lg font-bold text-sm transition-all ${activeTab === 'OVERVIEW' ? 'bg-zinc-800 text-white' : 'text-gray-500 hover:text-white hover:bg-zinc-900'}`}
           >
              <PieChart className="w-4 h-4" /> Overview
           </button>
           <button 
             onClick={() => setActiveTab('TIPS')}
             className={`flex items-center gap-3 px-4 py-3 rounded-lg font-bold text-sm transition-all ${activeTab === 'TIPS' ? 'bg-zinc-800 text-white' : 'text-gray-500 hover:text-white hover:bg-zinc-900'}`}
           >
              <Gift className="w-4 h-4" /> Tips & Alerts
           </button>
           <button 
             onClick={() => setActiveTab('SUBS')}
             className={`flex items-center gap-3 px-4 py-3 rounded-lg font-bold text-sm transition-all ${activeTab === 'SUBS' ? 'bg-zinc-800 text-white' : 'text-gray-500 hover:text-white hover:bg-zinc-900'}`}
           >
              <Star className="w-4 h-4" /> Subscriptions
           </button>
           <button 
             onClick={() => setActiveTab('SPONSORS')}
             className={`flex items-center gap-3 px-4 py-3 rounded-lg font-bold text-sm transition-all ${activeTab === 'SPONSORS' ? 'bg-zinc-800 text-white' : 'text-gray-500 hover:text-white hover:bg-zinc-900'}`}
           >
              <Briefcase className="w-4 h-4" /> Sponsors
           </button>
        </div>

        {/* Main Content */}
        <div className="flex-1 bg-black overflow-y-auto p-6 custom-scrollbar">
           
           {/* OVERVIEW TAB */}
           {activeTab === 'OVERVIEW' && (
              <div className="max-w-4xl mx-auto space-y-8 animate-fade-in">
                 
                 {/* Stats Cards */}
                 <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                    <div className="bg-zinc-900 border border-zinc-800 p-6 rounded-xl">
                       <div className="flex items-center gap-2 mb-4 text-gray-400">
                          <DollarSign className="w-5 h-5 text-freq-neon" />
                          <span className="text-xs font-bold uppercase tracking-wider">Total Revenue (30d)</span>
                       </div>
                       <div className="text-3xl font-black text-white mb-1">$1,240.50</div>
                       <div className="text-xs font-mono text-freq-neon flex items-center gap-1">
                          <TrendingUp className="w-3 h-3" /> +15% vs last month
                       </div>
                    </div>

                    <div className="bg-zinc-900 border border-zinc-800 p-6 rounded-xl">
                       <div className="flex items-center gap-2 mb-4 text-gray-400">
                          <Users className="w-5 h-5 text-freq-electric" />
                          <span className="text-xs font-bold uppercase tracking-wider">Active Subs</span>
                       </div>
                       <div className="text-3xl font-black text-white mb-1">86</div>
                       <div className="text-xs font-mono text-gray-500">
                          Generating ~$420/mo
                       </div>
                    </div>

                    <div className="bg-zinc-900 border border-zinc-800 p-6 rounded-xl">
                       <div className="flex items-center gap-2 mb-4 text-gray-400">
                          <Gift className="w-5 h-5 text-purple-400" />
                          <span className="text-xs font-bold uppercase tracking-wider">Avg. Tip</span>
                       </div>
                       <div className="text-3xl font-black text-white mb-1">$5.50</div>
                       <div className="text-xs font-mono text-gray-500">
                          Top tipper: @RetroKing ($50)
                       </div>
                    </div>
                 </div>

                 {/* Recent Transactions */}
                 <div className="bg-zinc-900 border border-zinc-800 rounded-xl overflow-hidden">
                    <div className="p-4 border-b border-zinc-800 flex justify-between items-center">
                       <h3 className="font-bold text-white">Recent Transactions</h3>
                       <button className="text-xs text-freq-electric hover:underline">View All</button>
                    </div>
                    <div className="divide-y divide-zinc-800">
                       {transactions.map((t) => (
                          <div key={t.id} className="p-4 flex items-center justify-between hover:bg-zinc-800/50 transition-colors">
                             <div className="flex items-center gap-4">
                                <div className={`w-10 h-10 rounded-full flex items-center justify-center ${
                                   t.type === 'TIP' ? 'bg-purple-500/10 text-purple-400' :
                                   t.type === 'SUB' ? 'bg-freq-neon/10 text-freq-neon' :
                                   'bg-blue-500/10 text-blue-400'
                                }`}>
                                   {t.type === 'TIP' && <Gift className="w-5 h-5" />}
                                   {t.type === 'SUB' && <Star className="w-5 h-5" />}
                                   {t.type === 'TICKET' && <Ticket className="w-5 h-5" />}
                                </div>
                                <div>
                                   <div className="font-bold text-white text-sm">{t.user}</div>
                                   <div className="text-xs text-gray-500 font-mono">{t.type} • {t.date}</div>
                                </div>
                             </div>
                             <div className="font-mono font-bold text-white">
                                +${t.amount.toFixed(2)}
                             </div>
                          </div>
                       ))}
                    </div>
                 </div>

              </div>
           )}

           {/* TIPS TAB */}
           {activeTab === 'TIPS' && (
              <div className="max-w-2xl mx-auto space-y-6 animate-fade-in">
                 <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-6">
                    <div className="flex items-center justify-between mb-6">
                       <div>
                          <h3 className="text-lg font-bold text-white">Enable Tipping</h3>
                          <p className="text-xs text-gray-500">Allow listeners to send one-time donations.</p>
                       </div>
                       <label className="relative inline-flex items-center cursor-pointer">
                          <input type="checkbox" className="sr-only peer" checked={enableTips} onChange={(e) => setEnableTips(e.target.checked)} />
                          <div className="w-11 h-6 bg-zinc-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-freq-neon"></div>
                       </label>
                    </div>
                    
                    {enableTips && (
                       <div className="space-y-4 pt-4 border-t border-zinc-800">
                          <div>
                             <label className="block text-xs font-bold text-gray-500 mb-2 uppercase">Minimum Tip Amount ($)</label>
                             <input type="number" defaultValue="1.00" className="bg-black border border-zinc-700 rounded p-2 text-white w-full max-w-[100px]" />
                          </div>
                          
                          <div className="flex items-center gap-3 p-3 bg-black/40 rounded border border-zinc-800">
                             <div className="p-2 bg-zinc-800 rounded text-freq-neon">
                                <AlertCircle className="w-4 h-4" />
                             </div>
                             <div className="flex-1">
                                <h4 className="text-sm font-bold text-white">On-Screen Alerts</h4>
                                <p className="text-xs text-gray-500">Show notification when a tip is received.</p>
                             </div>
                             <input type="checkbox" defaultChecked className="accent-freq-neon w-4 h-4" />
                          </div>
                       </div>
                    )}
                 </div>
              </div>
           )}

           {/* SUBSCRIPTIONS TAB */}
           {activeTab === 'SUBS' && (
              <div className="max-w-3xl mx-auto space-y-8 animate-fade-in">
                 <div className="bg-gradient-to-br from-zinc-900 to-black border border-zinc-800 rounded-xl p-8 relative overflow-hidden">
                    <div className="absolute top-0 right-0 p-4 opacity-10">
                       <Crown className="w-32 h-32" />
                    </div>
                    
                    <div className="relative z-10">
                       <h2 className="text-2xl font-black text-white mb-2">SUBSCRIPTION TIER</h2>
                       <p className="text-gray-400 text-sm max-w-md mb-6">
                          Offer your most loyal fans exclusive benefits for a monthly recurring price.
                       </p>

                       <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                          <div>
                             <label className="block text-xs font-bold text-gray-500 mb-2 uppercase">Monthly Price</label>
                             <div className="relative">
                                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400">$</span>
                                <input 
                                  type="number" 
                                  value={subPrice} 
                                  onChange={(e) => setSubPrice(e.target.value)}
                                  className="w-full bg-black border border-zinc-700 rounded-lg py-3 pl-8 pr-4 text-white font-mono text-lg focus:border-freq-electric focus:outline-none"
                                />
                             </div>
                             <p className="text-xs text-gray-500 mt-2">Platform fee: 10%</p>
                          </div>

                          <div>
                             <label className="block text-xs font-bold text-gray-500 mb-2 uppercase">Subscriber Perks</label>
                             <ul className="space-y-2">
                                <li className="flex items-center gap-2 text-sm text-gray-300">
                                   <Check className="w-4 h-4 text-freq-neon" /> Ad-free listening
                                </li>
                                <li className="flex items-center gap-2 text-sm text-gray-300">
                                   <Check className="w-4 h-4 text-freq-neon" /> Subscriber-only chat badge
                                </li>
                                <li className="flex items-center gap-2 text-sm text-gray-300">
                                   <Check className="w-4 h-4 text-freq-neon" /> Access to show archives
                                </li>
                                <li className="flex items-center gap-2 text-sm text-gray-500">
                                   <Plus className="w-4 h-4" /> Add custom perk...
                                </li>
                             </ul>
                          </div>
                       </div>

                       <div className="mt-8 pt-6 border-t border-zinc-800 flex justify-end">
                          <button className="bg-freq-electric text-black px-6 py-3 rounded font-bold hover:bg-white transition-colors">
                             SAVE CHANGES
                          </button>
                       </div>
                    </div>
                 </div>

                 {/* Paid Shows Preview */}
                 <div className="opacity-50 pointer-events-none">
                    <h3 className="font-bold text-white mb-4 flex items-center gap-2">
                       <Ticket className="w-5 h-5 text-gray-500" /> Paid Ticketed Shows (Coming Soon)
                    </h3>
                    <div className="bg-zinc-900 border border-dashed border-zinc-800 rounded-xl p-6 text-center text-gray-500 text-sm">
                       Create exclusive one-off events that require a ticket to enter.
                    </div>
                 </div>
              </div>
           )}

           {/* SPONSORS TAB */}
           {activeTab === 'SPONSORS' && (
              <div className="max-w-4xl mx-auto animate-fade-in">
                 <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-8">
                    <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-6">
                       <h3 className="text-lg font-bold text-white mb-4">Ad Slots</h3>
                       <p className="text-sm text-gray-400 mb-6">Manage available inventory for programmatic audio ads.</p>
                       <div className="space-y-4">
                          <div className="flex items-center justify-between p-3 bg-black/40 rounded border border-zinc-800">
                             <span className="text-sm font-bold text-white">Pre-roll Ads</span>
                             <span className="text-xs font-mono text-freq-neon">ACTIVE</span>
                          </div>
                          <div className="flex items-center justify-between p-3 bg-black/40 rounded border border-zinc-800">
                             <span className="text-sm font-bold text-white">Mid-roll Ads (30m)</span>
                             <span className="text-xs font-mono text-gray-500">DISABLED</span>
                          </div>
                       </div>
                    </div>

                    <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-6">
                       <h3 className="text-lg font-bold text-white mb-4">Direct Sponsorships</h3>
                       <div className="text-center py-8">
                          <Briefcase className="w-12 h-12 text-zinc-700 mx-auto mb-3" />
                          <p className="text-sm text-gray-400 mb-4">No active sponsors yet.</p>
                          <button className="text-xs font-bold text-freq-electric border border-freq-electric px-4 py-2 rounded hover:bg-freq-electric hover:text-black transition-colors">
                             OPEN MARKETPLACE
                          </button>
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

// Helper for 'Plus' icon not imported
const Plus = ({ className }: { className?: string }) => (
  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
    <path d="M5 12h14" />
    <path d="M12 5v14" />
  </svg>
);

export default MonetizationHub;