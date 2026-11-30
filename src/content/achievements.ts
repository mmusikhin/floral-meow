export const achievements = {
  'clean-river': { title: 'Dry Paws', detail: 'Cross Willow Run on your first try.' },
  'clean-glade': { title: 'A Quiet Bouquet', detail: 'Finish Pip’s quest without getting caught.' },
  summit: { title: 'Above the Cedars', detail: 'Reach the summit of Cedar Peak.' },
  'clean-cave': { title: 'Light on Your Paws', detail: 'Escape Hush Cave on your first try.' },
  'first-fish': { title: 'First Catch', detail: 'Land your first fish.' },
  'legendary-fish': { title: 'A River Legend', detail: 'Land a legendary fish.' },
} as const;

export type Achievement = keyof typeof achievements;
export type CleanRun = Extract<Achievement, `clean-${string}`>;
export const cleanRuns: readonly CleanRun[] = ['clean-river', 'clean-glade', 'clean-cave'];
