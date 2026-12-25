export function speechBudget(minutes: number, wordsPerMinute: number, pauseSeconds: number) {
  const available = Math.max(0, minutes * 60 - pauseSeconds)
  return Math.floor(available * wordsPerMinute / 60 + 1e-9)
}
