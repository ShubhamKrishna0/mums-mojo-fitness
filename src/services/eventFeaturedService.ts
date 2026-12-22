import {
  collection,
  doc,
  getDocs,
  query,
  serverTimestamp,
  where,
  writeBatch,
  updateDoc,
} from 'firebase/firestore';
import { db } from '../config/firebase';

/**
 * Service to manage the spotlight / featured event in Firestore.
 * Guarantees optimal, atomic replacement so only one event is featured at a time.
 */
export class EventFeaturedService {
  /**
   * Finds all document IDs currently marked as featured
   * (checks both `isFeatured` and legacy `featured` boolean fields).
   */
  static async getFeaturedEventDocIds(): Promise<string[]> {
    try {
      const eventsRef = collection(db, 'events');
      const [snapIsFeatured, snapFeatured] = await Promise.all([
        getDocs(query(eventsRef, where('isFeatured', '==', true))),
        getDocs(query(eventsRef, where('featured', '==', true))),
      ]);

      const ids = new Set<string>();
      snapIsFeatured.forEach((d) => ids.add(d.id));
      snapFeatured.forEach((d) => ids.add(d.id));
      return Array.from(ids);
    } catch (err) {
      console.error('[EventFeaturedService] Error fetching featured event IDs:', err);
      return [];
    }
  }

  /**
   * Sets an existing event as the single featured event atomically.
   * Any other event that is currently featured is unfeatured in the same batch.
   */
  static async setFeaturedEvent(eventId: string): Promise<void> {
    const existingFeaturedIds = await this.getFeaturedEventDocIds();
    const batch = writeBatch(db);

    // Unfeature any other previously featured events
    for (const id of existingFeaturedIds) {
      if (id !== eventId) {
        batch.update(doc(db, 'events', id), {
          isFeatured: false,
          featured: false,
          updatedAt: serverTimestamp(),
        });
      }
    }

    // Set target event as featured
    batch.update(doc(db, 'events', eventId), {
      isFeatured: true,
      featured: true,
      updatedAt: serverTimestamp(),
    });

    await batch.commit();
  }

  /**
   * Unfeatures an event.
   */
  static async unfeatureEvent(eventId: string): Promise<void> {
    await updateDoc(doc(db, 'events', eventId), {
      isFeatured: false,
      featured: false,
      updatedAt: serverTimestamp(),
    });
  }
}
