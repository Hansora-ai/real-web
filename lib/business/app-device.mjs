// One phone, one free gift. The app sends the phone's own number (Android ID); only a hash of it is stored.
import crypto from 'node:crypto';

export function deviceHash(id) {
  const value = String(id || '').trim().toLowerCase();
  if (!/^[0-9a-f]{12,64}$/.test(value) || /^(.)\1+$/.test(value) || value === '9774d56d682e549c') return null; // known broken number shared by many phones
  return crypto.createHash('sha256').update(`hansora-app-device:${value}`).digest('hex');
}
