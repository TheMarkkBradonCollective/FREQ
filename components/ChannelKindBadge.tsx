import React from 'react';
import { Radio, Wifi } from 'lucide-react';
import { CHANNEL_SPECS, channelKind, type FreqChannelKind } from '../lib/channelKind';

const ChannelKindBadge: React.FC<{ kind?: FreqChannelKind; className?: string }> = ({ kind = channelKind(), className = '' }) => {
  const spec = CHANNEL_SPECS[kind];
  const Icon = kind === 'local' ? Wifi : Radio;
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide ${kind === 'local' ? 'border-[#19d36b]/40 bg-[#19d36b]/10 text-[#8ef0b8]' : 'border-tw-purple/40 bg-tw-purple/10 text-tw-purple-l'} ${className}`}
      title={`${spec.label}: ${spec.audio}`}
    >
      <Icon className="h-3 w-3" aria-hidden />
      {spec.shortLabel}
    </span>
  );
};

export default ChannelKindBadge;
