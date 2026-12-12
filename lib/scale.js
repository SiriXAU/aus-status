export const AUS_SCALE = [
  {
    level: 1,
    status: "C**t's F**ked!",
    blurb: 'Absolute shambles from top to bottom. Put the kettle on and stay off the news.',
    color: '#dc2626',
    ink: '#ffffff',
    tier: 'critical'
  },
  {
    level: 2,
    status: 'Proper Cooked',
    blurb: 'Wheels have well and truly come off. Pretty bleak reading out there.',
    color: '#ea580c',
    ink: '#0b1120',
    tier: 'severe'
  },
  {
    level: 3,
    status: 'Bit Grim, Mate',
    blurb: 'Bit rough going today; plenty more headaches than wins.',
    color: '#d97706',
    ink: '#0b1120',
    tier: 'poor'
  },
  {
    level: 4,
    status: 'A Bit Dicey',
    blurb: 'Few sketchy patches about. Worth keeping half an eye on things.',
    color: '#ca8a04',
    ink: '#0b1120',
    tier: 'shaky'
  },
  {
    level: 5,
    status: "She'll Be Right",
    blurb: 'Nothing on fire, nothing to write home about. Business as usual.',
    color: '#eab308',
    ink: '#0b1120',
    tier: 'neutral'
  },
  {
    level: 6,
    status: 'Not Too Shabby',
    blurb: 'Could be better, could be heaps worse. Ticking along alright.',
    color: '#84cc16',
    ink: '#0b1120',
    tier: 'decent'
  },
  {
    level: 7,
    status: 'Fair Dinkum Good',
    blurb: 'Pretty solid run of news today. Not a bad day to be up and about.',
    color: '#22c55e',
    ink: '#0b1120',
    tier: 'good'
  },
  {
    level: 8,
    status: 'Bonza',
    blurb: 'Looking pretty flash out there. Plenty going our way.',
    color: '#10b981',
    ink: '#0b1120',
    tier: 'great'
  },
  {
    level: 9,
    status: 'Bloody Ripper!',
    blurb: 'Cracker of a day all round. Good yarns coming in thick and fast.',
    color: '#047857',
    ink: '#ffffff',
    tier: 'excellent'
  },
  {
    level: 10,
    status: 'Fark Yeah!',
    blurb: "Doesn't get much better than this. Crack a cold one and enjoy it.",
    color: '#065f46',
    ink: '#ffffff',
    tier: 'peak'
  }
];

export function levelMeta(score) {
  const n = Number(score);
  const clamped = Number.isFinite(n) ? Math.max(1, Math.min(10, Math.round(n))) : 5;
  return AUS_SCALE[clamped - 1];
}
