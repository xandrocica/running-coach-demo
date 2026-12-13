import { supabase } from './supabase';
import { DEMO_USER } from '../demo/mockData';

export async function getCachedAuthUser() {
  try {
    if (typeof supabase?.auth?.getSession === 'function') {
      const { data } = await supabase.auth.getSession();
      if (data && 'session' in data) {
        return data.session?.user || null;
      }
    }
    if (typeof supabase?.auth?.getUser === 'function') {
      const { data } = await supabase.auth.getUser();
      return data?.user || null;
    }
  } catch {
    return null;
  }
  return DEMO_USER;
}

export async function requireAuthUser() {
  const user = await getCachedAuthUser();
  if (!user) throw new Error('Utente non autenticato');
  return user;
}
