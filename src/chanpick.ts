/**
 * The channels picked in Home's channel row (handles, lower case; none = every channel). One more filter on top of
 * the others, for Home and the Shorts feed alike. Kept only while the app is open: it is for exploring, and a feed
 * still stuck on one channel the next day would be a surprise.
 */
export const chanPick = { on: [] as string[] };
