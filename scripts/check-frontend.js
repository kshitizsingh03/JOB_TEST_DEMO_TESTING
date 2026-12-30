import {apiOrigin} from '../src/services/apiUrl.js';
const origin=apiOrigin(process.env.VITE_API_URL);
if (!origin.startsWith('https://') || origin.endsWith('.example.com')) {
  throw new Error('Set VITE_API_URL in Amplify to your real HTTPS API origin without /api.');
}
if (Object.keys(process.env).some(key => key.startsWith('VITE_') && key !== 'VITE_API_URL')) {
  throw new Error('Only VITE_API_URL is expected. Remove any other public VITE_ variables.');
}
console.log('Frontend API origin checked.');
