import { supabase } from '@lib/supabaseClient.js'

// URL publique d'une image du bucket "images" (bucket public).
// Le navigateur la met en cache : plus de retéléchargement à chaque visite.
export function getImageUrl(imageName, bucket = 'images') {
  if (!imageName) return null
  return supabase.storage.from(bucket).getPublicUrl(imageName).data.publicUrl
}
