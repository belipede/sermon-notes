// Photos live in their own store on the phone and in the private "photos" bucket in Supabase.
// A note only keeps the photo's id, so editing a note never re-uploads its photos.
import { db, newId } from './db.js';
import { getClient, currentUser, photoPath, scheduleSync } from './sync.js';

const urls = new Map();

export async function dataUrlToBlob(dataUrl) {
  return (await fetch(dataUrl)).blob();
}

export function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
}

// Saves a (compressed) photo and returns its id.
export async function storePhoto(dataUrl, id = newId()) {
  const existing = await db.getPhoto(id);
  if (!existing) await db.putPhoto({ id, blob: await dataUrlToBlob(dataUrl), uploaded: false });
  scheduleSync();
  return id;
}

// A URL the page can show. Falls back to downloading from the cloud on a new device.
export async function photoUrl(block) {
  if (!block.photoId) return block.photo || ''; // a note from an older app version
  if (urls.has(block.photoId)) return urls.get(block.photoId);
  let p = await db.getPhoto(block.photoId);
  if (!p) {
    try {
      const c = await getClient();
      const user = await currentUser();
      if (!c || !user) return '';
      const { data, error } = await c.storage.from('photos').download(photoPath(user.id, block.photoId));
      if (error || !data) return '';
      p = { id: block.photoId, blob: data, uploaded: true };
      await db.putPhoto(p);
    } catch { return ''; }
  }
  const url = URL.createObjectURL(p.blob);
  urls.set(block.photoId, url);
  return url;
}

export async function photoDataUrl(block) {
  if (!block.photoId) return block.photo || '';
  await photoUrl(block); // makes sure it is on the phone
  const p = await db.getPhoto(block.photoId);
  return p ? blobToDataUrl(p.blob) : '';
}
