/**
 * The auctioneer's opening welcome. She speaks one passage from each of the five parts, so a full welcome lasts 30 to 40 seconds and
 * there are 3,125 of them. `lib/welcome.ts` in the web app chooses the passages and uses every version before it repeats one.
 */
export const WELCOME: readonly (readonly string[])[] = [
  [ // the greeting
    'Ladies and gentlemen, a very warm welcome to the IPL 2027 Mock Auction! It is wonderful to have every one of you here with us.',
    'Hello, hello, and welcome to the IPL 2027 Mock Auction! The room is full, the lights are up, and you can feel the excitement already!',
    'Welcome, everybody, to the IPL 2027 Mock Auction! Wherever you are watching from, pull your chair in close. This is going to be special!',
    'Cricket fans, this is the moment! Welcome to the IPL 2027 Mock Auction, the one day when a raised paddle can change a whole season!',
    'A very big welcome to you all! This is the IPL 2027 Mock Auction, and I am absolutely thrilled to be your auctioneer today!',
  ],
  [ // the 20th anniversary
    'And this is no ordinary year. We are celebrating the 20th anniversary of the IPL! Twenty seasons of sixes, last-ball finishes, and pure joy!',
    'There is an extra sparkle today, because this is the 20th anniversary of the IPL! Twenty unforgettable seasons, from that very first night to this one.',
    'It is a landmark too, the 20th anniversary of the league we all love. Twenty seasons of heroes, heartbreak, and roaring crowds have brought us here.',
    'And what an occasion! The IPL is marking its 20th anniversary, and every legend, every trophy, and every roar of the crowd is part of this story!',
    'We are making history as well. This is the 20th anniversary of the IPL, twenty glorious seasons that changed cricket forever!',
  ],
  [ // the franchises
    'Around the room, the franchises have done their homework. The purses are ready, the plans are secret, and nobody is giving anything away.',
    'Every franchise has a dream, a plan, and a purse. By the end of this auction, we will know whose nerve was the strongest.',
    'The tables are set, and the purses are loaded. Rivals are smiling at each other now, but trust me, that will not last long!',
    'Look at the faces at those tables! Months of planning come down to a few seconds, one raised paddle, and a very brave heart.',
    'There are squads to finish, gaps to fill, and only so much money to spend. Every single bid today is going to matter.',
  ],
  [ // the players
    'Waiting in the wings are proven match winners and fearless young talents, each one hoping to hear that hammer fall for him.',
    'There are big names on this list, and there are names you will be hearing for years to come. Every one of them deserves his moment.',
    'For the players, this is the longest wait of all. One call, one fall of the hammer, and a whole new chapter begins.',
    'Some of these names you know by heart. Others, you are about to learn. And that is the magic of auction day!',
    'Somewhere on this list is the next great story of the IPL. The only question is, who will be bold enough to write it?',
  ],
  [ // here we go
    'So, paddles at the ready, everybody! Keep your eyes on the hammer, and hold on to your seats. Let the auction begin!',
    'Are we ready? I know I am! Franchises, good luck to every one of you. Now, let us bring out our very first player!',
    'Right then, that is enough from me! Take a deep breath, get those paddles up, and may the best table win. Here we go!',
    'The hammer is in my hand, the clock is set, and the stage is all yours. Good luck, everyone. Let us get started!',
    'We have waited long enough! Franchises, the floor is yours. Let us make some history. Bring on the first player!',
  ],
]
export const PASSAGES = WELCOME.length
export const welcomeOk = (x: unknown): x is number[] => Array.isArray(x) && x.length === PASSAGES && x.every((n, i) => Number.isInteger(n) && n >= 0 && n < WELCOME[i]!.length)
export const welcomeClip = (part: number, pick: number) => `w${'abcde'[part]}${pick}`
/** Quiet between passages, and after the last one before the first player. */
export const BREATH = { between: 350, end: 1000 }
