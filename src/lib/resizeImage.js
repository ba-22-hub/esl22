// src/utils/resizeImage.js
// Réduit une image dans le navigateur avant l'upload vers Supabase Storage.
// Renvoie le fichier d'origine si ce n'est pas une image ou si la réduction ne fait rien gagner.

export async function resizeImage(file, maxPx = 800, quality = 0.8) {
  if (!file || !file.type?.startsWith('image/')) return file;

  let bitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    return file; // format non lisible par le navigateur (HEIC…) : on envoie tel quel
  }

  const scale = Math.min(1, maxPx / Math.max(bitmap.width, bitmap.height));
  const width = Math.round(bitmap.width * scale);
  const height = Math.round(bitmap.height * scale);

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  canvas.getContext('2d').drawImage(bitmap, 0, 0, width, height);
  bitmap.close();

  // PNG conservé en PNG (transparence des logos), tout le reste en JPEG
  const type = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, type, quality));

  if (!blob || blob.size >= file.size) return file;

  const name = type === 'image/jpeg' ? file.name.replace(/\.[^.]+$/, '.jpg') : file.name;
  return new File([blob], name, { type, lastModified: Date.now() });
}

/* Exemple d'utilisation, là où l'admin envoie l'image d'un article :

import { resizeImage } from '../utils/resizeImage';

const optimized = await resizeImage(file);
const fileName = normalizeFileName(optimized.name);   // utiliser le nom du fichier RÉDUIT
const { error } = await supabase.storage
  .from('images')
  .upload(fileName, optimized, {
    cacheControl: '31536000',        // 1 an au lieu de 1 h par défaut
    contentType: optimized.type,
    upsert: true,
  });
*/
