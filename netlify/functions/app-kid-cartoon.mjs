// Kid Cartoon for the phone app: app credits only, OpenAI check, no Creem. Rules and messages: lib/app-credits/kid-cartoon.mjs
// (which uses moderateFreeGeneration and refuses with app_purchase_required). Not a run-* function on purpose.
import { handleAppKidCartoon } from '../../lib/app-credits/kid-cartoon.mjs';

export const handler = (event) => handleAppKidCartoon(event);
