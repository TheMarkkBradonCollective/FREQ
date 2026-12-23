import React, { useState } from 'react';
import { Radio, Upload, ArrowRight, ArrowLeft, Check, ShieldAlert, Globe, Lock, Music } from 'lucide-react';

interface CreateStationWizardProps {
  onComplete: (data: any) => void;
  onCancel: () => void;
}

const CreateStationWizard: React.FC<CreateStationWizardProps> = ({ onComplete, onCancel }) => {
  const [step, setStep] = useState(1);
  const [formData, setFormData] = useState({
    name: '',
    genre: '',
    description: '',
    isExplicit: false,
    isPrivate: false,
    coverImage: null as string | null
  });

  const handleNext = () => setStep(step + 1);
  const handleBack = () => setStep(step - 1);

  const renderStepIndicator = () => (
    <div className="flex items-center justify-center gap-4 mb-12">
      {[1, 2, 3].map((s) => (
        <div key={s} className="flex items-center gap-2">
          <div 
            className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold transition-all border-2 ${
              step === s 
                ? 'bg-freq-neon text-black border-freq-neon' 
                : step > s 
                  ? 'bg-freq-electric text-black border-freq-electric'
                  : 'bg-transparent text-tw-text border-tw-border'
            }`}
          >
            {step > s ? <Check className="w-4 h-4" /> : s}
          </div>
          {s < 3 && <div className={`w-12 h-0.5 ${step > s ? 'bg-freq-electric' : 'bg-tw-hover'}`} />}
        </div>
      ))}
    </div>
  );

  return (
    <div className="flex flex-col items-center justify-center min-h-full p-6 animate-fade-in">
      <div className="max-w-xl w-full">
        
        {/* Header */}
        <div className="text-center mb-10">
           <h1 className="text-4xl font-black text-white mb-2 tracking-tighter">CREATE A STATION</h1>
           <p className="text-tw-text font-mono">Setup your frequency. Own the air.</p>
        </div>

        {renderStepIndicator()}

        <div className="bg-freq-panel border border-tw-border rounded-xl p-8 relative overflow-hidden shadow-2xl">
          {/* Step 1: Identity */}
          {step === 1 && (
            <div className="space-y-6 animate-fade-in">
              <h2 className="text-xl font-bold text-white flex items-center gap-2">
                <Radio className="w-5 h-5 text-freq-neon" />
                Station Identity
              </h2>
              
              <div>
                <label className="block text-xs font-mono font-bold text-tw-text mb-2 uppercase">Station Name</label>
                <input 
                  type="text" 
                  value={formData.name}
                  onChange={e => setFormData({...formData, name: e.target.value})}
                  placeholder="e.g. Midnight Radio"
                  className="w-full bg-black border border-tw-border rounded-lg p-4 text-white text-lg focus:border-freq-neon focus:outline-none transition-colors"
                  autoFocus
                />
              </div>

              <div>
                <label className="block text-xs font-mono font-bold text-tw-text mb-2 uppercase">Primary Genre(s)</label>
                <div className="relative">
                   <Music className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-tw-text" />
                   <input 
                    type="text" 
                    value={formData.genre}
                    onChange={e => setFormData({...formData, genre: e.target.value})}
                    placeholder="e.g. Synthwave, Talk, Lofi"
                    className="w-full bg-black border border-tw-border rounded-lg p-4 pl-12 text-white focus:border-freq-electric focus:outline-none transition-colors"
                  />
                </div>
                <p className="text-xs text-tw-muted mt-2">Separate tags with commas.</p>
              </div>
            </div>
          )}

          {/* Step 2: Branding */}
          {step === 2 && (
            <div className="space-y-6 animate-fade-in">
              <h2 className="text-xl font-bold text-white flex items-center gap-2">
                <Upload className="w-5 h-5 text-freq-electric" />
                Visuals & Info
              </h2>

              <div>
                <label className="block text-xs font-mono font-bold text-tw-text mb-2 uppercase">Station Logo / Cover</label>
                <div className="border-2 border-dashed border-tw-border rounded-lg p-8 flex flex-col items-center justify-center bg-black/50 hover:bg-black hover:border-freq-electric transition-colors cursor-pointer group">
                  <div className="w-16 h-16 rounded-full bg-tw-hover flex items-center justify-center mb-4 group-hover:scale-110 transition-transform">
                    <Upload className="w-6 h-6 text-tw-text group-hover:text-white" />
                  </div>
                  <p className="text-sm text-white font-bold">Click to upload cover art</p>
                  <p className="text-xs text-tw-muted mt-1">Recommended: 1080x1080px (JPG, PNG)</p>
                </div>
              </div>

              <div>
                <label className="block text-xs font-mono font-bold text-tw-text mb-2 uppercase">Description</label>
                <textarea 
                  value={formData.description}
                  onChange={e => setFormData({...formData, description: e.target.value})}
                  placeholder="What is your show about?"
                  rows={4}
                  className="w-full bg-black border border-tw-border rounded-lg p-4 text-white focus:border-freq-electric focus:outline-none transition-colors resize-none"
                />
              </div>
            </div>
          )}

          {/* Step 3: Settings */}
          {step === 3 && (
            <div className="space-y-6 animate-fade-in">
               <h2 className="text-xl font-bold text-white flex items-center gap-2">
                <ShieldAlert className="w-5 h-5 text-freq-alert" />
                Broadcast Settings
              </h2>

              <div className="bg-black/50 border border-tw-border rounded-lg p-4 flex items-center justify-between group hover:border-tw-border transition-colors">
                 <div className="flex items-center gap-4">
                    <div className="w-10 h-10 rounded bg-tw-hover flex items-center justify-center text-tw-text">
                      <ShieldAlert className="w-5 h-5" />
                    </div>
                    <div>
                      <h4 className="font-bold text-white">Explicit Content</h4>
                      <p className="text-xs text-tw-text">Does your show contain mature themes?</p>
                    </div>
                 </div>
                 <label className="relative inline-flex items-center cursor-pointer">
                    <input type="checkbox" className="sr-only peer" checked={formData.isExplicit} onChange={e => setFormData({...formData, isExplicit: e.target.checked})} />
                    <div className="w-11 h-6 bg-tw-hover peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-tw-border after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-freq-alert"></div>
                 </label>
              </div>

              <div className="bg-black/50 border border-tw-border rounded-lg p-4 flex items-center justify-between group hover:border-tw-border transition-colors">
                 <div className="flex items-center gap-4">
                    <div className="w-10 h-10 rounded bg-tw-hover flex items-center justify-center text-tw-text">
                      {formData.isPrivate ? <Lock className="w-5 h-5" /> : <Globe className="w-5 h-5" />}
                    </div>
                    <div>
                      <h4 className="font-bold text-white">Visibility</h4>
                      <p className="text-xs text-tw-text">{formData.isPrivate ? 'Invite-only access' : 'Visible to everyone'}</p>
                    </div>
                 </div>
                 <label className="relative inline-flex items-center cursor-pointer">
                    <input type="checkbox" className="sr-only peer" checked={formData.isPrivate} onChange={e => setFormData({...formData, isPrivate: e.target.checked})} />
                    <div className="w-11 h-6 bg-tw-hover peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-tw-border after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-freq-electric"></div>
                 </label>
              </div>
              
              <div className="mt-8 pt-6 border-t border-tw-border text-center">
                <p className="text-xs text-tw-text mb-4">By creating a station, you agree to the <a href="#" className="text-freq-neon hover:underline">Community Guidelines</a>.</p>
                <button 
                  onClick={() => onComplete(formData)}
                  className="w-full py-4 bg-freq-neon text-black font-black text-lg tracking-widest rounded-lg hover:bg-white hover:scale-[1.02] transition-all shadow-none"
                >
                  CREATE STATION
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Footer Nav */}
        <div className="flex justify-between mt-8">
          <button 
            onClick={step === 1 ? onCancel : handleBack}
            className="text-tw-text hover:text-white font-mono font-bold text-sm flex items-center gap-2 transition-colors px-4 py-2"
          >
            <ArrowLeft className="w-4 h-4" /> {step === 1 ? 'CANCEL' : 'BACK'}
          </button>

          {step < 3 && (
            <button 
              onClick={handleNext}
              disabled={!formData.name && step === 1}
              className="bg-white text-black px-6 py-2 rounded font-bold flex items-center gap-2 hover:bg-freq-electric transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              NEXT <ArrowRight className="w-4 h-4" />
            </button>
          )}
        </div>

      </div>
    </div>
  );
};

export default CreateStationWizard;