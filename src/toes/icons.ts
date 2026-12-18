// Drawn icons for TOES. Every arrow and caret is drawn, never a glyph.

// Dropdown presets, on a 16px grid, stroked in the option's colour
const PRESET: Record<string, string> = {
  check: '<circle cx="8" cy="8" r="6.2"/><path d="M5.3 8.2l1.8 1.8 3.6-3.8"/>',
  clock: '<circle cx="8" cy="8" r="6.2"/><path d="M8 4.6V8l2.4 1.5"/>',
  shield: '<path d="M8 1.8l5 1.9v3.9c0 3.1-2.1 5.6-5 6.6-2.9-1-5-3.5-5-6.6V3.7z"/>',
  chip: '<rect x="4" y="4" width="8" height="8" rx="1.5"/><path d="M6.5 1.8V4M9.5 1.8V4M6.5 12v2.2M9.5 12v2.2M1.8 6.5H4M1.8 9.5H4M12 6.5h2.2M12 9.5h2.2"/>',
  flag: '<path d="M3.5 14.2V2.2"/><path d="M3.5 2.6h8.3l-1.7 2.9 1.7 2.9H3.5"/>',
  // Continents, each a symbol of the part of the world it stands for
  castle: '<path d="M3.2 14.2V5.4h1.9v1.5h1.4V5.4h3v1.5h1.4V5.4h1.9v8.8z"/><path d="M6.6 14.2v-2.6a1.4 1.4 0 0 1 2.8 0v2.6"/><path d="M8 5.4V2.2l2.2.8L8 3.8"/>',
  pagoda: '<path d="M8 1.6v1.6"/><path d="M2.4 6.4C4.6 6 6.4 4.9 8 3.2c1.6 1.7 3.4 2.8 5.6 3.2"/><path d="M4.6 6.6v2"/><path d="M11.4 6.6v2"/><path d="M2.8 9.4c1.9-.2 3.6-.8 5.2-1.7 1.6.9 3.3 1.5 5.2 1.7"/><path d="M4.9 9.6v4.6M11.1 9.6v4.6M3.4 14.2h9.2"/>',
  torch: '<path d="M5.8 8.6h4.4"/><path d="M6.4 8.6l.9 5.6h1.4l.9-5.6"/><path d="M8 7.2c-1.7-.6-2.4-2.2-1.5-3.8.3.8.8 1.2 1.3 1.3-.3-1.4.4-2.6 1.4-3.2 0 1.5 1.5 2.3 1.3 3.9-.1 1.1-1.1 1.7-2.5 1.8z"/>',
  palm: '<path d="M8.9 14.2c.4-2.9 0-5.3-1.2-7.3"/><path d="M7.7 6.9C6.2 5.4 4.2 5.2 2.6 6c1.6.1 2.7.7 3.3 1.6"/><path d="M7.7 6.9c-.3-2.1 1-3.7 2.9-4.2-1 .9-1.4 2-1.4 3.2"/><path d="M7.7 6.9c1.8-1.1 3.9-.9 5.6.4-1.6-.2-3 .1-3.9.8"/><path d="M7.7 6.9c-2 0-3.4 1.1-4 2.8"/><path d="M5.4 14.2h6.2"/>',
  snowflake: '<path d="M8 1.6v12.8M2.5 4.8l11 6.4M2.5 11.2l11-6.4"/><path d="M6.5 2.6L8 4l1.5-1.4M6.5 13.4L8 12l1.5 1.4M2.3 6.6l1.9-.4-.6-1.9M13.7 9.4l-1.9.4.6 1.9M2.3 9.4l1.9.4-.6 1.9M13.7 6.6l-1.9-.4.6-1.9"/>',
  // University types
  book: '<path d="M8 4.2C6.6 3.2 4.6 2.8 2.2 3v9.4c2.4-.2 4.4.2 5.8 1.2 1.4-1 3.4-1.4 5.8-1.2V3c-2.4-.2-4.4.2-5.8 1.2z"/><path d="M8 4.2v9.4"/>',
  gear: '<path d="M6.64 3.5L6.65 1.85L9.35 1.85L9.36 3.5L10.22 3.85L11.4 2.69L13.31 4.6L12.15 5.78L12.5 6.64L14.15 6.65L14.15 9.35L12.5 9.36L12.15 10.22L13.31 11.4L11.4 13.31L10.22 12.15L9.36 12.5L9.35 14.15L6.65 14.15L6.64 12.5L5.78 12.15L4.6 13.31L2.69 11.4L3.85 10.22L3.5 9.36L1.85 9.35L1.85 6.65L3.5 6.64L3.85 5.78L2.69 4.6L4.6 2.69L5.78 3.85z"/><circle cx="8" cy="8" r="1.9"/>',
  cross: '<path d="M6.2 2.2h3.6v4h4v3.6h-4v4H6.2v-4h-4V6.2h4z"/>',
  coins: '<rect x="1.6" y="4.2" width="12.8" height="7.6" rx="1.2"/><circle cx="8" cy="8" r="1.8"/><path d="M4.2 6.6v2.8M11.8 6.6v2.8"/>',
  wheat: '<path d="M8 2v12.4"/><path d="M5.2 3.6C5.6 5 6.6 6 8 6.4 9.4 6 10.4 5 10.8 3.6M5.2 6.8C5.6 8.2 6.6 9.2 8 9.6c1.4-.4 2.4-1.4 2.8-2.8M5.2 10C5.6 11.4 6.6 12.4 8 12.8c1.4-.4 2.4-1.4 2.8-2.8"/>',
  board: '<rect x="2" y="2.6" width="12" height="8.4" rx="1"/><path d="M5.4 14.2L7 11M10.6 14.2L9 11M4.6 5.6h4.2M4.6 8h2.6"/>',
  swords: '<path d="M2.6 2.6l8.2 8.2M13.4 2.6l-8.2 8.2"/><path d="M9.6 12.2l2.6-2.6M6.4 12.2L3.8 9.6M11.4 11.4l2 2M4.6 11.4l-2 2"/>',
  palette: '<path d="M8 2C4.6 2 2 4.5 2 7.7c0 3.2 2.6 5.9 5.6 5.9 1 0 1.5-.6 1.5-1.3 0-.9-.8-1.1-.8-1.9 0-.7.6-1.2 1.4-1.2h1.6c1.6 0 2.7-1.2 2.7-2.8C14 4.1 11.3 2 8 2z"/><circle cx="5.2" cy="7.2" r=".8"/><circle cx="7.4" cy="4.8" r=".8"/><circle cx="10.4" cy="5.2" r=".8"/>',
  candle: '<rect x="5.8" y="6.4" width="4.4" height="7.8" rx=".6"/><path d="M8 6.4V5"/><path d="M8 4.8c-1-.5-1.2-1.7-.2-3 .2.9 1.4 1.4 1.1 2.4-.1.4-.4.6-.9.6z"/><path d="M3.6 14.2h8.8"/>',
  anchor: '<circle cx="8" cy="3.4" r="1.4"/><path d="M8 4.8v9.4M5.4 7h5.2M2.8 9.4c.4 2.8 2.6 4.8 5.2 4.8s4.8-2 5.2-4.8M2.8 9.4l-.9 1.2M2.8 9.4l1.3.6M13.2 9.4l.9 1.2M13.2 9.4l-1.3.6"/>',
  penguin: '<path d="M8 1.8c-2 0-3.1 1.7-3.1 3.9v2.6c0 3 1.3 5.4 3.1 5.4s3.1-2.4 3.1-5.4V5.7c0-2.2-1.1-3.9-3.1-3.9z"/><path d="M6.6 6.8c.4-.5.9-.7 1.4-.7s1 .2 1.4.7c.3.6.4 1.3.4 2.2 0 2-.8 3.4-1.8 3.4S6.2 11 6.2 9c0-.9.1-1.6.4-2.2z"/><path d="M4.9 7.6L3.2 9.9M11.1 7.6l1.7 2.3"/><path d="M6.7 14.4H5.5M9.3 14.4h1.2"/><circle cx="6.9" cy="4.3" r=".55" fill="currentColor" stroke="none"/><circle cx="9.1" cy="4.3" r=".55" fill="currentColor" stroke="none"/><path d="M7.4 5.1h1.2L8 5.8z" fill="currentColor" stroke-width=".8"/>',
}

export function preset(name: string, color: string): string {
  return `<svg class="tz-pi" width="15" height="15" viewBox="0 0 16 16" fill="none" style="color:${color}" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${PRESET[name] ?? ''}</svg>`
}

const s = (w: number, body: string, extra = '') =>
  `<svg width="${w}" height="${w}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"${extra}>${body}</svg>`

export const I = {
  caretDown: '<svg class="tz-car" width="9" height="9" viewBox="0 0 10 10"><path d="M5 8L1 2h8z" fill="currentColor"/></svg>',
  caretUp: '<svg class="tz-car" width="9" height="9" viewBox="0 0 10 10"><path d="M5 2l4 6H1z" fill="currentColor"/></svg>',
  jump: '<svg class="tz-jump" width="11" height="11" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M4 2h6v6M10 2L3 9"/></svg>',
  check: '<svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M2.5 6.3l2.3 2.3 4.7-5"/></svg>',
  sort: '<svg width="10" height="12" viewBox="0 0 10 12"><path d="M5 1l3.5 4h-7z M5 11L1.5 7h7z" fill="currentColor"/></svg>',
  filter: s(14, '<path d="M4 5h16l-6 7.5V19l-4 1.5v-8z"/>'),
  download: s(14, '<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>'),
  undo: s(14, '<path d="M9 14L4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/>'),
  redo: s(14, '<path d="M15 14l5-5-5-5"/><path d="M20 9H10a6 6 0 0 0 0 12h3"/>'),
  alignL: s(14, '<path d="M4 6h16M4 12h10M4 18h14"/>'),
  alignC: s(14, '<path d="M4 6h16M7 12h10M5 18h14"/>'),
  alignR: s(14, '<path d="M4 6h16M10 12h10M6 18h14"/>'),
  rowAdd: s(15, '<rect x="3.5" y="4.5" width="17" height="15" rx="2"/><path d="M3.5 10h17M12 13v5M9.5 15.5h5"/>'),
  trash: s(15, '<path d="M4 7h16M9 7V4.5h6V7M6.5 7l1 13h9l1-13"/>'),
  globe: s(18, '<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.6 2.6 2.6 14.4 0 17M12 3.5c-2.6 2.6-2.6 14.4 0 17"/>', ' stroke-width="1.9"'),
  // a pillared hall under a pediment
  university: s(18, '<path d="M3 9.5L12 4l9 5.5M4.5 20h15M3 20h18M6 10.5v7M10 10.5v7M14 10.5v7M18 10.5v7"/>', ' stroke-width="1.9"'),
  city: s(18, '<path d="M4 20V9l5-3v14M9 20V4l7 3v13M16 20v-9l4 2v7M3 20h18"/>', ' stroke-width="1.9"'),
  // two lines running into one
  merge: s(14, '<path d="M6 3v3c0 3.5 6 4.5 6 8.5V21M18 3v3c0 3.5-6 4.5-6 8.5"/>'),
  close: s(12, '<path d="M6 6l12 12M18 6L6 18"/>'),
}
