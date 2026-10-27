/**
 * Google Sheets layout: one tab per table. Row 1 of each tab is the header row,
 * in exactly this column order. scripts/setup-sheet.mjs (plain JS so Node can import it directly) writes these headers.
 */
/** @type {{ Users: string[]; Profiles: string[]; StreamSettings: string[]; Billing: string[]; StaffMembers: string[]; Stations: string[] }} */
export const TABS = {
  Users: ['id', 'email', 'password_hash', 'created_at'],
  Profiles: ['id', 'email', 'display_name', 'handle', 'has_station', 'station_name', 'created_at'],
  StreamSettings: ['user_id', 'mount', 'bitrate_kbps', 'public_listen_url', 'stream_key', 'icecast_host', 'icecast_port'],
  Billing: ['user_id', 'plan_id', 'plan_label', 'status', 'renews_at', 'payment_method_last4'],
  StaffMembers: ['user_id', 'role', 'title', 'assigned_at', 'assigned_by', 'notes'],
  Stations: ['id', 'owner_id', 'name', 'host_name', 'genre', 'description', 'is_live', 'listeners', 'current_track', 'listen_url', 'updated_at'],
};
