import {
  addDoc,
  collection,
  serverTimestamp,
} from 'firebase/firestore';
import { db } from '../config/firebase';

export interface CommunityInquiry {
  firstName: string;
  lastName: string;
  location: string;
  zipcode: string;
  phone: string;
  email: string;
  reason: string;
  createdAt?: unknown;
}

const INQUIRIES_COLLECTION = collection(db, 'communityInquiries');

/**
 * Submit a new "Bring MFM to Your Area" chapter inquiry to Firestore
 */
export async function submitCommunityInquiry(
  inquiry: Omit<CommunityInquiry, 'createdAt'>
): Promise<string> {
  // Validate basic required fields
  if (!inquiry.firstName.trim() || !inquiry.lastName.trim()) {
    throw new Error('Please provide your first and last name.');
  }
  if (!inquiry.email.trim() || !inquiry.email.includes('@')) {
    throw new Error('Please provide a valid email address.');
  }
  if (!inquiry.location.trim()) {
    throw new Error('Please provide your city and state.');
  }
  if (!inquiry.reason.trim()) {
    throw new Error('Please let us know why you would like to bring MFM to your area.');
  }

  const docRef = await addDoc(INQUIRIES_COLLECTION, {
    ...inquiry,
    createdAt: serverTimestamp(),
  });

  return docRef.id;
}
