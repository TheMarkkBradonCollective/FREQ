import React from 'react';

/**
 * FREQ icon set (List M2).
 * Hand-built 24px radio-hardware icons: square caps, mitred joins, simple
 * linework that matches the black / faded-green studio look. No third-party
 * icon pack. Every icon accepts the SVG props used across the app
 * (className, size, strokeWidth, aria-hidden, and so on).
 */
export interface FreqIconProps extends Omit<React.SVGProps<SVGSVGElement>, 'children'> {
  size?: number | string;
}

type IconDef = { paths: string[]; fill?: boolean };

const DEFS: Record<string, IconDef> = {
  Activity: { paths: ['M2 12h4l2.5-7 4 14 2.5-7H22'] },
  ArrowDown: { paths: ['M12 4v15M6 13l6 6 6-6'] },
  ArrowLeft: { paths: ['M20 12H5M11 6l-6 6 6 6'] },
  ArrowUp: { paths: ['M12 20V5M6 11l6-6 6 6'] },
  ArrowRight: { paths: ['M4 12h15M13 6l6 6-6 6'] },
  BarChart2: { paths: ['M3 4h18v16H3zM8 16v-5M12 16V8M16 16v-3'] },
  BarChart3: { paths: ['M4 19l5-6 4 3 7-9M4 5v15h17'] },
  Bell: { paths: ['M6 17V11a6 6 0 0 1 12 0v6l2 2H4l2-2zM10 21h4'] },
  Calendar: { paths: ['M4 6h16v14H4zM4 10h16M8 3v5M16 3v5'] },
  CalendarDays: { paths: ['M4 6h16v14H4zM4 10h16M8 3v5M16 3v5M8 14h2v2H8zM14 14h2v2h-2z'] },
  Check: { paths: ['M4 12l5 5L20 6'] },
  CheckCircle2: { paths: ['M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM8 12l3 3 5-6'] },
  ChevronDown: { paths: ['M5 9l7 7 7-7'] },
  ChevronLeft: { paths: ['M15 5l-7 7 7 7'] },
  ChevronRight: { paths: ['M9 5l7 7-7 7'] },
  Clock: { paths: ['M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7v5l4 2'] },
  Compass: { paths: ['M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM15.5 8.5l-2 5-5 2 2-5z'] },
  CreditCard: { paths: ['M3 6h18v12H3zM3 10h18M6 15h4'] },
  Crown: { paths: ['M4 18h16M4 18L3 8l5 4 4-7 4 7 5-4-1 10z'] },
  DollarSign: { paths: ['M12 3v18M16 7c0-2-2-3-4-3s-4 1-4 3 2 3 4 3 4 1 4 3-2 3-4 3-4-1-4-3'] },
  Download: { paths: ['M12 3v12M7 10l5 5 5-5M4 20h16'] },
  ExternalLink: { paths: ['M14 4h6v6M20 4l-9 9M18 14v6H4V6h6'] },
  Eye: { paths: ['M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z'] },
  EyeOff: { paths: ['M3 3l18 18M10 5.3c.7-.2 1.3-.3 2-.3 6 0 10 7 10 7a17 17 0 0 1-3.2 4M6.3 6.5A17 17 0 0 0 2 12s4 7 10 7c1.8 0 3.5-.6 4.9-1.4M9.9 9.9a3 3 0 0 0 4.2 4.2'] },
  Gem: { paths: ['M7 4h10l4 6-9 10L3 10zM3 10h18M9 4l-2 6 5 10 5-10-2-6'] },
  Headphones: { paths: ['M4 14v-2a8 8 0 0 1 16 0v2M4 14h4v6H6a2 2 0 0 1-2-2zM20 14h-4v6h2a2 2 0 0 0 2-2z'] },
  Heart: { paths: ['M12 20S3 14.5 3 8.8A4.8 4.8 0 0 1 12 6a4.8 4.8 0 0 1 9 2.8C21 14.5 12 20 12 20z'] },
  History: { paths: ['M4 12a8 8 0 1 0 2.3-5.7M4 4v4h4M12 8v4l3 2'] },
  Home: { paths: ['M3 11l9-8 9 8M5 10v10h14V10M10 20v-6h4v6'] },
  Laptop: { paths: ['M5 5h14v11H5zM2 19h20l-2-3H4z'] },
  Link2: { paths: ['M9 15l6-6M8 12l-2 2a3.5 3.5 0 0 0 5 5l2-2M16 12l2-2a3.5 3.5 0 0 0-5-5l-2 2'] },
  List: { paths: ['M4 6h16M4 12h16M4 18h16'] },
  ListMusic: { paths: ['M4 6h11M4 12h8M4 18h6M18 5v11M14 18a2.5 2.5 0 1 0 5 0 2.5 2.5 0 0 0-5 0z'] },
  Loader2: { paths: ['M12 3a9 9 0 1 0 9 9'] },
  LogOut: { paths: ['M10 4H4v16h6M14 8l4 4-4 4M9 12h10'] },
  Maximize2: { paths: ['M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5'] },
  Megaphone: { paths: ['M4 10v4l12 5V5L4 10zM16 9h2a3 3 0 0 1 0 6h-2M7 14v4'] },
  MessageCircle: { paths: ['M4 5h16v11H9l-5 4zM8 10h8M8 13h5'] },
  Disc3: { paths: ['M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM12 12h.01'] },
  Mic2: { paths: ['M9 5h6v9H9zM9 9h6M12 14v5M8 21h8M8 18h8'] },
  Music: { paths: ['M9 18V5l10-2v13M9 18a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0zM19 16a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0z'] },
  Music2: { paths: ['M7 17V7l12-3v10M7 17a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0zM19 14a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0z'] },
  Pause: { paths: ['M7 5h4v14H7zM13 5h4v14h-4z'] },
  PhoneOff: { paths: ['M3 3l18 18M8 4l2 4-3 2c1 3 4 6 7 7l2-3 4 2v3c0 1-1 2-2 2C10 21 3 14 3 6c0-1 1-2 2-2z'] },
  Play: { paths: ['M7 4l13 8-13 8z'] },
  Radio: { paths: ['M4 9h16v11H4zM7 9l10-5M8 14h3M8 17h5M16 13h1M16 16h1'] },
  RefreshCw: { paths: ['M20 7v5h-5M4 17v-5h5M19 12a7 7 0 0 0-12-4L4 12M5 12a7 7 0 0 0 12 4l3-4'] },
  Save: { paths: ['M5 4h11l3 3v13H5zM8 4v5h7V4M8 20v-6h8v6'] },
  Search: { paths: ['M10 4a6 6 0 1 0 0 12 6 6 0 0 0 0-12zM15 15l5 5'] },
  SearchX: { paths: ['M10 4a6 6 0 1 0 0 12 6 6 0 0 0 0-12zM15 15l5 5M8 8l4 4M12 8l-4 4'] },
  Send: { paths: ['M3 11l18-8-8 18-2-8z'] },
  Settings: { paths: ['M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2'] },
  Share2: { paths: ['M12 3v11M8 7l4-4 4 4M5 13v7h14v-7'] },
  Shield: { paths: ['M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z'] },
  ShieldCheck: { paths: ['M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6zM8.5 12l2.5 2.5 4.5-5'] },
  Smartphone: { paths: ['M7 2h10v20H7zM10 5h4M11 19h2'] },
  Star: { paths: ['M12 3l2.8 6 6.2.7-4.6 4.2 1.3 6.1L12 17l-5.7 3 1.3-6.1L3 9.7 9.2 9z'] },
  User: { paths: ['M12 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM4 21c0-4 3.6-6 8-6s8 2 8 6'] },
  UserPlus: { paths: ['M10 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM3 21c0-4 3-6 7-6 2 0 4 .5 5.2 1.5M19 11v6M16 14h6'] },
  Users: { paths: ['M9 4a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7zM2 21c0-4 3-6 7-6s7 2 7 6M16 5a3.5 3.5 0 0 1 0 7M18 15c2.5.6 4 2.4 4 5'] },
  Volume2: { paths: ['M4 9h4l5-4v14l-5-4H4zM16 9a4 4 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11'] },
  VolumeX: { paths: ['M4 9h4l5-4v14l-5-4H4zM16 9l6 6M22 9l-6 6'] },
  Wifi: { paths: ['M2 8a16 16 0 0 1 20 0M5 12a11 11 0 0 1 14 0M8.5 16a5.5 5.5 0 0 1 7 0M12 20h.01'] },
  WifiOff: { paths: ['M3 3l18 18M2 8a16 16 0 0 1 4-3M9 5.5A16 16 0 0 1 22 8M5 12a11 11 0 0 1 3-2.5M12 9.5a11 11 0 0 1 7 2.5M8.5 16a5.5 5.5 0 0 1 7 0M12 20h.01'] },
  X: { paths: ['M5 5l14 14M19 5L5 19'] },
};

function makeIcon(name: string, def: IconDef): React.FC<FreqIconProps> {
  const Icon: React.FC<FreqIconProps> = ({ className, size, strokeWidth, ...rest }) => (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      width={size ?? '1em'}
      height={size ?? '1em'}
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth ?? 1.8}
      strokeLinecap="square"
      strokeLinejoin="miter"
      aria-hidden="true"
      focusable="false"
      data-freq-icon={name}
      className={className}
      {...rest}
    >
      {def.paths.map((d, index) => (
        <path key={index} d={d} />
      ))}
    </svg>
  );
  Icon.displayName = `FreqIcon(${name})`;
  return Icon;
}

export const Activity = makeIcon('Activity', DEFS.Activity);
export const ArrowDown = makeIcon('ArrowDown', DEFS.ArrowDown);
export const ArrowLeft = makeIcon('ArrowLeft', DEFS.ArrowLeft);
export const ArrowUp = makeIcon('ArrowUp', DEFS.ArrowUp);
export const ArrowRight = makeIcon('ArrowRight', DEFS.ArrowRight);
export const BarChart2 = makeIcon('BarChart2', DEFS.BarChart2);
export const BarChart3 = makeIcon('BarChart3', DEFS.BarChart3);
export const Bell = makeIcon('Bell', DEFS.Bell);
export const Calendar = makeIcon('Calendar', DEFS.Calendar);
export const CalendarDays = makeIcon('CalendarDays', DEFS.CalendarDays);
export const Check = makeIcon('Check', DEFS.Check);
export const CheckCircle2 = makeIcon('CheckCircle2', DEFS.CheckCircle2);
export const ChevronDown = makeIcon('ChevronDown', DEFS.ChevronDown);
export const ChevronLeft = makeIcon('ChevronLeft', DEFS.ChevronLeft);
export const ChevronRight = makeIcon('ChevronRight', DEFS.ChevronRight);
export const Clock = makeIcon('Clock', DEFS.Clock);
export const Compass = makeIcon('Compass', DEFS.Compass);
export const CreditCard = makeIcon('CreditCard', DEFS.CreditCard);
export const Crown = makeIcon('Crown', DEFS.Crown);
export const DollarSign = makeIcon('DollarSign', DEFS.DollarSign);
export const Download = makeIcon('Download', DEFS.Download);
export const ExternalLink = makeIcon('ExternalLink', DEFS.ExternalLink);
export const Eye = makeIcon('Eye', DEFS.Eye);
export const EyeOff = makeIcon('EyeOff', DEFS.EyeOff);
export const Gem = makeIcon('Gem', DEFS.Gem);
export const Headphones = makeIcon('Headphones', DEFS.Headphones);
export const Heart = makeIcon('Heart', DEFS.Heart);
export const History = makeIcon('History', DEFS.History);
export const Home = makeIcon('Home', DEFS.Home);
export const Laptop = makeIcon('Laptop', DEFS.Laptop);
export const Link2 = makeIcon('Link2', DEFS.Link2);
export const List = makeIcon('List', DEFS.List);
export const ListMusic = makeIcon('ListMusic', DEFS.ListMusic);
export const Loader2 = makeIcon('Loader2', DEFS.Loader2);
export const LogOut = makeIcon('LogOut', DEFS.LogOut);
export const Maximize2 = makeIcon('Maximize2', DEFS.Maximize2);
export const Megaphone = makeIcon('Megaphone', DEFS.Megaphone);
export const MessageCircle = makeIcon('MessageCircle', DEFS.MessageCircle);
export const Disc3 = makeIcon('Disc3', DEFS.Disc3);
export const Mic2 = makeIcon('Mic2', DEFS.Mic2);
export const Music = makeIcon('Music', DEFS.Music);
export const Music2 = makeIcon('Music2', DEFS.Music2);
export const Pause = makeIcon('Pause', DEFS.Pause);
export const PhoneOff = makeIcon('PhoneOff', DEFS.PhoneOff);
export const Play = makeIcon('Play', DEFS.Play);
export const Radio = makeIcon('Radio', DEFS.Radio);
export const RefreshCw = makeIcon('RefreshCw', DEFS.RefreshCw);
export const Save = makeIcon('Save', DEFS.Save);
export const Search = makeIcon('Search', DEFS.Search);
export const SearchX = makeIcon('SearchX', DEFS.SearchX);
export const Send = makeIcon('Send', DEFS.Send);
export const Settings = makeIcon('Settings', DEFS.Settings);
export const Share2 = makeIcon('Share2', DEFS.Share2);
export const Shield = makeIcon('Shield', DEFS.Shield);
export const ShieldCheck = makeIcon('ShieldCheck', DEFS.ShieldCheck);
export const Smartphone = makeIcon('Smartphone', DEFS.Smartphone);
export const Star = makeIcon('Star', DEFS.Star);
export const User = makeIcon('User', DEFS.User);
export const UserPlus = makeIcon('UserPlus', DEFS.UserPlus);
export const Users = makeIcon('Users', DEFS.Users);
export const Volume2 = makeIcon('Volume2', DEFS.Volume2);
export const VolumeX = makeIcon('VolumeX', DEFS.VolumeX);
export const Wifi = makeIcon('Wifi', DEFS.Wifi);
export const WifiOff = makeIcon('WifiOff', DEFS.WifiOff);
export const X = makeIcon('X', DEFS.X);

export type FreqIcon = React.FC<FreqIconProps>;
export default DEFS;
