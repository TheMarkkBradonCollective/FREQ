import React, { useRef, useState } from 'react';
import { ArrowLeft, CreditCard, DollarSign, ExternalLink } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { updateBilling } from '../services/authService';
import { AppView } from '../types';

interface BillingViewProps {
  onBack: () => void;
  onNavigate: (view: AppView) => void;
}

const PLANS = [
  { id: 'free' as const, name: 'Free Listener', price: '$0', perks: ['Public listening', 'Follow stations', 'Chat as listener'] },
  {
    id: 'creator' as const,
    name: 'Creator',
    price: '$12/mo',
    perks: ['Station page', 'Stream settings', 'Basic monetization', 'Analytics'],
  },
  {
    id: 'pro' as const,
    name: 'Pro',
    price: '$29/mo',
    perks: ['Priority support', 'Extended station analytics', 'Help fund FREQ development'],
  },
];

const BillingView: React.FC<BillingViewProps> = ({ onBack, onNavigate }) => {
  const { user, refreshUser } = useAuth();
  const [busyPlan, setBusyPlan] = useState('');
  const [planError, setPlanError] = useState('');
  const busyRef = useRef(false);
  if (!user) return null;

  const selectPlan = async (planId: (typeof PLANS)[number]['id']) => {
    if (busyPlan || busyRef.current) return;
    busyRef.current = true;
    const plan = PLANS.find((p) => p.id === planId)!;
    setBusyPlan(planId);
    setPlanError('');
    try {
      await updateBilling({
        planId,
        planLabel: plan.name,
        status: planId === 'free' ? 'active' : 'trialing',
        renewsAt: planId === 'free' ? null : new Date(Date.now() + 30 * 86400000).toISOString(),
        paymentMethodLast4: planId === 'free' ? null : '4242',
      });
      await refreshUser();
    } catch (err) {
      setPlanError(err instanceof Error ? err.message : 'Could not save that plan. Try again.');
    } finally {
      busyRef.current = false;
      setBusyPlan('');
    }
  };

  return (
    <div className="p-6 max-w-3xl mx-auto pb-24 animate-fade-in">
      <button onClick={onBack} className="flex items-center gap-2 text-tw-text hover:text-white mb-6">
        <ArrowLeft className="w-5 h-5" /> Back
      </button>
      <h1 className="text-3xl font-black tracking-tighter mb-2">Billing & plans</h1>
      <p className="text-tw-text text-sm mb-8">
        Manage subscription and payouts. Monetization tools connect to your creator dashboard.
      </p>

      <div className="bg-tw-card border border-tw-border rounded-xl p-6 mb-8 flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs font-mono text-tw-text uppercase">Current plan</p>
          <p className="text-xl font-bold text-white">{user.billing.planLabel}</p>
          <p className="text-sm text-tw-text capitalize">Status: {user.billing.status.replace('_', ' ')}</p>
        </div>
        {user.billing.paymentMethodLast4 && (
          <div className="flex items-center gap-2 text-tw-text">
            <CreditCard className="w-5 h-5" />
            <span className="font-mono text-sm">•••• {user.billing.paymentMethodLast4}</span>
          </div>
        )}
      </div>

      <div className="grid gap-4 md:grid-cols-3 mb-8">
        {PLANS.map((plan) => (
          <div
            key={plan.id}
            className={`border rounded-xl p-5 ${
              user.billing.planId === plan.id ? 'border-freq-neon bg-freq-neon/5' : 'border-tw-border bg-tw-card'
            }`}
          >
            <h3 className="font-black text-lg">{plan.name}</h3>
            <p className="text-2xl font-black text-white my-2">{plan.price}</p>
            <ul className="text-xs text-tw-text space-y-1 mb-4">
              {plan.perks.map((p) => (
                <li key={p}>• {p}</li>
              ))}
            </ul>
            <button
              onClick={() => selectPlan(plan.id)}
              disabled={user.billing.planId === plan.id || Boolean(busyPlan)}
              className="w-full py-2 text-sm font-bold rounded-lg border border-tw-border hover:border-freq-neon disabled:opacity-50"
            >
              {busyPlan === plan.id ? 'Saving…' : user.billing.planId === plan.id ? 'Current' : 'Select'}
            </button>
          </div>
        ))}
      </div>

      {planError && <p role="alert" className="mb-6 rounded-lg border border-[#c48080]/45 bg-[#c48080]/10 px-3 py-2 text-xs text-[#e2b7b7]">{planError}</p>}

      <button
        onClick={() => onNavigate(AppView.MONETIZATION)}
        className="w-full p-4 bg-tw-card border border-tw-border rounded-xl flex items-center justify-between hover:border-freq-electric"
      >
        <div className="flex items-center gap-3">
          <DollarSign className="w-5 h-5 text-freq-neon" />
          <span className="font-bold">Open monetization hub</span>
        </div>
        <ExternalLink className="w-4 h-4 text-tw-text" />
      </button>

      <p className="text-[11px] text-tw-muted mt-6">
        Plan changes are saved to your billing row. Card charging still needs a payment provider.
      </p>
    </div>
  );
};

export default BillingView;
