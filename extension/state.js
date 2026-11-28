async function transact(store, mode, action) {
  const db = await new Promise((resolve,reject) => {
    const req = indexedDB.open('mica-portable-handoff',1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore('choices');
      req.result.createObjectStore('packets');
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  try {
    return await new Promise((resolve,reject) => {
      const tx = db.transaction(store,mode);
      const req = action(tx.objectStore(store));
      tx.oncomplete = () => resolve(req.result);
      tx.onabort = () => reject(tx.error || Error('Storage operation cancelled.'));
      tx.onerror = () => reject(tx.error);
    });
  } finally { db.close(); }
}
