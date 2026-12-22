import {
  collection,
  doc,
  getDocs,
  onSnapshot,
  query,
  where,
  addDoc,
  updateDoc,
  deleteDoc,
  serverTimestamp,
} from 'firebase/firestore';
import { db } from '../config/firebase';
import { Sponsor } from '../types';

export const DEFAULT_PRESET_SPONSORS: Sponsor[] = [];

const SPONSORS_COLLECTION = collection(db, 'sponsors');

/**
 * Normalizes a Firestore sponsor document into a clean Sponsor object
 */
function mapSponsorDoc(id: string, data: Record<string, unknown>): Sponsor {
  const promoArray = Array.isArray(data.promotions) ? data.promotions : [];
  const createdAtDate = (data.createdAt as { toDate?: () => Date })?.toDate
    ? (data.createdAt as { toDate: () => Date }).toDate()
    : new Date();
  const updatedAtDate = (data.updatedAt as { toDate?: () => Date })?.toDate
    ? (data.updatedAt as { toDate: () => Date }).toDate()
    : undefined;

  return {
    id,
    name: (data.name as string) || 'Community Partner',
    logo: (data.logo as string) || (data.logoUrl as string) || '',
    description: (data.description as string) || '',
    tier: (data.tier as 1 | 2 | 3) || 2,
    featuredTitle: (data.featuredTitle as string) || '',
    featuredImageUrl: (data.featuredImageUrl as string) || (data.imageUrl as string) || '',
    website: (data.website as string) || '',
    promotions: promoArray.map((item, idx) => {
      const p = item as Record<string, unknown>;
      const validUntil = (p.validUntil as { toDate?: () => Date })?.toDate
        ? (p.validUntil as { toDate: () => Date }).toDate()
        : new Date();
      return {
        id: (p.id as string) || `promo-${idx}`,
        title: (p.title as string) || 'Member Perk',
        description: (p.description as string) || '',
        discountCode: (p.discountCode as string) || '',
        discountPercentage: (p.discountPercentage as number) || 0,
        validUntil,
        isActive: (p.isActive as boolean) ?? true,
        imageUrl: (p.imageUrl as string) || '',
      };
    }),
    isActive: (data.isActive as boolean) ?? true,
    order: (data.order as number) ?? 99,
    createdAt: createdAtDate,
    updatedAt: updatedAtDate,
  };
}

/**
 * Fetch all active sponsors sorted by tier and order
 */
export async function getSponsors(): Promise<Sponsor[]> {
  try {
    const q = query(SPONSORS_COLLECTION, where('isActive', '==', true));
    const snapshot = await getDocs(q);
    if (!snapshot.empty) {
      const list = snapshot.docs.map((docSnap) =>
        mapSponsorDoc(docSnap.id, docSnap.data())
      );
      // Sort by Tier ascending (Tier 1 first) then order
      return list.sort((a, b) => (a.tier || 2) - (b.tier || 2) || (a.order || 0) - (b.order || 0));
    }
  } catch (err) {
    console.warn('⚠️ [SponsorService] Failed to query sponsors:', err);
  }
  return [];
}

/**
 * Real-time subscription to active sponsors
 */
export function subscribeToSponsors(callback: (sponsors: Sponsor[]) => void): () => void {
  try {
    const q = query(SPONSORS_COLLECTION);
    return onSnapshot(
      q,
      (snapshot) => {
        if (!snapshot.empty) {
          const list = snapshot.docs.map((docSnap) =>
            mapSponsorDoc(docSnap.id, docSnap.data())
          );
          const activeList = list
            .filter((s) => s.isActive)
            .sort((a, b) => (a.tier || 2) - (b.tier || 2) || (a.order || 0) - (b.order || 0));
          callback(activeList);
        } else {
          callback([]);
        }
      },
      (err) => {
        console.warn('⚠️ [SponsorService] Snapshot error:', err);
        callback([]);
      }
    );
  } catch (err) {
    console.warn('⚠️ [SponsorService] Failed to subscribe:', err);
    callback([]);
    return () => {};
  }
}

/**
 * Create a new Sponsor in Firestore (Admin)
 */
export async function createSponsor(
  data: Omit<Sponsor, 'id' | 'createdAt' | 'updatedAt'>
): Promise<string> {
  const docRef = await addDoc(SPONSORS_COLLECTION, {
    ...data,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  return docRef.id;
}

/**
 * Update an existing Sponsor in Firestore (Admin)
 */
export async function updateSponsor(
  id: string,
  data: Partial<Sponsor>
): Promise<void> {
  const docRef = doc(db, 'sponsors', id);
  await updateDoc(docRef, {
    ...data,
    updatedAt: serverTimestamp(),
  });
}

/**
 * Delete a Sponsor from Firestore (Admin)
 */
export async function deleteSponsor(id: string): Promise<void> {
  if (!id || id.endsWith('-default')) return;
  const docRef = doc(db, 'sponsors', id);
  await deleteDoc(docRef);
}
