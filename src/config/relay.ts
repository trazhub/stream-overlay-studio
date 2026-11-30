/**
 * Address of the deployed relay in worker/, such as https://relay.example.com
 * While it is empty, the Studio hides automatic YouTube counting.
 */
const DEPLOYED_RELAY_URL = 'https://overlay.voxelport.in';

export const RELAY_URL: string = import.meta.env.VITE_RELAY_URL ?? DEPLOYED_RELAY_URL;
