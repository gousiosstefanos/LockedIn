/** @typedef {{key: string, time: number, reason: string, data: object}} Checkpoint */
function archiveStore() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('lockedin-history', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('copies', { keyPath: 'key' });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
/** @param {string} owner @param {Checkpoint} [entry] @returns {Promise<Checkpoint[]>} */
export async function copiesFor(owner, entry) {
  const conn = await archiveStore();
  try {
    return await new Promise((resolve, reject) => {
      const tx = conn.transaction('copies', entry ? 'readwrite' : 'readonly'),
        store = tx.objectStore('copies');
      const request = store.getAll(IDBKeyRange.bound(owner + ':', owner + ':\uffff'));
      let list = [];
      request.onsuccess = () => {
        list = request.result.reverse();
        if (entry && (!list.length || JSON.stringify(list[0].data) !== JSON.stringify(entry.data))) {
          store.put(entry);
          list.unshift(entry);
          for (const old of list.splice(6)) store.delete(old.key);
        }
      };
      tx.oncomplete = () => resolve(list);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    conn.close();
  }
}
