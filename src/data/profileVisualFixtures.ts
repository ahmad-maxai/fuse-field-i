export interface ProfileVisualData {
  userId: string;
  name: string;
  email: string;
  statusItems: readonly string[];
}

/**
 * Static demonstration profile data matching the approved Profile reference.
 * Does not represent a real authenticated account or live user record.
 */
export const PROFILE_VISUAL_FIXTURE: ProfileVisualData = {
  userId: '109XXXX',
  name: 'John Doe',
  email: 'johndoe@gmail.com',
  statusItems: ['Account type/role', 'Account Status'],
} as const;
