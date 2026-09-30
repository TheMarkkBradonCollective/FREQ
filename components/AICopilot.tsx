import React, { useState } from 'react';
import { generateShowScript, generateShowTitle } from '../services/geminiService';
import { Sparkles, MessageSquare, Mic, Loader2, Copy } from 'lucide-react';

const AICopilot: React.FC = () => {
  const [mode, setMode] = useState<'script' | 'title'>('script');
  const [input1, setInput1] = useState('');
  const [input2, setInput2] = useState('');
  const [output, setOutput] = useState<string | string[]>('');
  const [loading, setLoading] = useState(false);

  const handleGenerate = async () => {
    if (!input1) return;
    setLoading(true);
    
    if (mode === 'script') {
      const result = await generateShowScript(input1, input2 || 'Energetic and cool');
      setOutput(result);
    } else {
      const result = await generateShowTitle(input1, input2 || 'Music');
      setOutput(result);
    }
    
    setLoading(false);
  };

  return (
    <div className="h-full bg-freq-panel border-l border-freq-dark flex flex-col">
      <div className="p-4 border-b border-freq-dark flex items-center gap-2">
        <Sparkles className="w-5 h-5 text-freq-electric" />
        <h3 className="font-mono font-bold text-freq-electric tracking-widest">FREQ AI PRODUCER</h3>
      </div>

      <div className="p-4 flex gap-2">
        <button 
          onClick={() => { setMode('script'); setOutput(''); }}
          className={`flex-1 py-2 text-xs font-bold uppercase tracking-wider rounded border ${mode === 'script' ? 'bg-freq-electric text-black border-freq-electric' : 'bg-transparent text-gray-500 border-gray-700 hover:border-freq-electric'}`}
        >
          Script Gen
        </button>
        <button 
          onClick={() => { setMode('title'); setOutput(''); }}
          className={`flex-1 py-2 text-xs font-bold uppercase tracking-wider rounded border ${mode === 'title' ? 'bg-freq-electric text-black border-freq-electric' : 'bg-transparent text-gray-500 border-gray-700 hover:border-freq-electric'}`}
        >
          Title Gen
        </button>
      </div>

      <div className="flex-1 p-4 overflow-y-auto space-y-4">
        <div>
          <label className="block text-xs text-gray-500 mb-1 font-mono uppercase">
            {mode === 'script' ? 'Topic / Song' : 'Genre'}
          </label>
          <input 
            type="text" 
            value={input1}
            onChange={(e) => setInput1(e.target.value)}
            className="w-full bg-freq-dark border border-gray-800 rounded p-2 text-sm text-white focus:border-freq-electric focus:outline-none"
            placeholder={mode === 'script' ? "e.g. Intro for the new Weeknd track" : "e.g. Deep House"}
          />
        </div>

        <div>
          <label className="block text-xs text-gray-500 mb-1 font-mono uppercase">
            {mode === 'script' ? 'Vibe / Tone' : 'Keywords'}
          </label>
          <input 
            type="text" 
            value={input2}
            onChange={(e) => setInput2(e.target.value)}
            className="w-full bg-freq-dark border border-gray-800 rounded p-2 text-sm text-white focus:border-freq-electric focus:outline-none"
            placeholder={mode === 'script' ? "e.g. Hype, Late Night, Chill" : "e.g. Summer, Driving"}
          />
        </div>

        <button 
          onClick={handleGenerate}
          disabled={loading || !input1}
          className="w-full bg-white text-black font-bold py-3 rounded hover:bg-gray-200 disabled:opacity-50 flex justify-center items-center gap-2"
        >
          {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
          GENERATE
        </button>

        {output && (
          <div className="mt-6 animate-fade-in">
            <div className="flex justify-between items-center mb-2">
              <span className="text-xs text-freq-neon font-mono uppercase">Output</span>
              <button className="text-gray-500 hover:text-white" title="Copy">
                <Copy className="w-3 h-3" />
              </button>
            </div>
            
            <div className="bg-freq-dark p-3 rounded border border-gray-800 text-sm leading-relaxed text-gray-200 font-mono">
               {Array.isArray(output) ? (
                 <ul className="list-disc pl-4 space-y-2">
                   {output.map((t, i) => <li key={i}>{t}</li>)}
                 </ul>
               ) : (
                 <p>{output}</p>
               )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default AICopilot;