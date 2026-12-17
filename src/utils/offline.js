// With Firestore's offline cache, a write is applied locally at once but its promise only settles
// when the server confirms it. Offline, that would leave the page stuck on "Saving...", so the
// write is left queued (it syncs on reconnect) and the caller continues.
export function settled(write) {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    write.catch(error => console.error('A change made offline could not be synced:', error));
    return Promise.resolve();
  }
  return write;
}
