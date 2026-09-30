export const DEPARTMENTS = [
  { id: 'producer', name: 'Show Production', who: 'Producer', control: 'Coordinates the entire show and all departments' },
  { id: 'host', name: 'Show Control', who: 'Host', control: 'What the audience sees and interacts with' },
  { id: 'dj', name: 'DJ Studio', who: 'DJ / Music', control: 'Music and DJ performance' },
  { id: 'video', name: 'Visual Control', who: 'Video Team', control: 'Everything the audience sees' },
  { id: 'production', name: 'Audio Control', who: 'Audio / Production', control: 'Everything the audience hears' },
  { id: 'moderation', name: 'Moderation', who: 'Audience Management', control: 'Viewer behavior and community safety' },
  { id: 'broadcast', name: 'Broadcast Operations', who: 'Technical / Broadcast', control: 'Live broadcast and technical systems' },
  { id: 'digital', name: 'Digital / Content', who: 'Digital Media', control: 'Clips, publishing, social, and digital content' },
] as const;

export type DepartmentId = (typeof DEPARTMENTS)[number]['id'];
